import { readFileSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';
import { bearer } from './sessionHelper.js';
import { createStudySessionStore, MAX_SESSION_RESOURCES, MAX_SESSION_BYTES, STUDY_SESSION_TTL_MS } from '../services/studySessionStore.js';

const image = readFileSync(new URL('./fixtures/page.png', import.meta.url));

function pdfWithPages(pageCount = 1) {
  const stream = 'BT /F1 9 Tf 10 10 Td (study notes) Tj ET';
  const contentId = pageCount + 3;
  const bodies = ['<< /Type /Catalog /Pages 2 0 R >>'];
  bodies.push(`<< /Type /Pages /Kids [${Array.from({ length: pageCount }, (_, index) => `${index + 3} 0 R`).join(' ')}] /Count ${pageCount} >>`);
  for (let page = 0; page < pageCount; page += 1) {
    bodies.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /Font << /F1 ${contentId + 1} 0 R >> >> /Contents ${contentId} 0 R >>`);
  }
  bodies.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  bodies.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  bodies.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

describe('study resource sessions', () => {
  const app = createApp(loadEnv({ NODE_ENV: 'test', ENABLE_DEMO_MODE: 'true' }));

  it('retains multiple valid image resources for the owner without returning binary data', async () => {
    const owner = await bearer(app);
    const created = await request(app)
      .post('/api/study-sessions')
      .set('Authorization', owner)
      .send({ context: { subject: 'Biology', chapter: 'Plant nutrition' } })
      .expect(201);
    const sessionId = created.body.sessionId as string;

    const first = await request(app)
      .post(`/api/study-sessions/${sessionId}/resources`)
      .set('Authorization', owner)
      .attach('resource', image, { filename: 'notes.png', contentType: 'image/png' })
      .expect(201);
    const second = await request(app)
      .post(`/api/study-sessions/${sessionId}/resources`)
      .set('Authorization', owner)
      .attach('resource', image, { filename: 'diagram.png', contentType: 'image/png' })
      .expect(201);

    expect(first.body.resource).toMatchObject({ displayName: 'notes.png', status: 'ready' });
    expect(second.body.resource).toMatchObject({ displayName: 'diagram.png', status: 'ready' });
    expect(JSON.stringify(first.body)).not.toContain(image.toString('base64'));

    const listed = await request(app)
      .get(`/api/study-sessions/${sessionId}`)
      .set('Authorization', owner)
      .expect(200);
    expect(listed.body.resources).toHaveLength(2);
    expect(JSON.stringify(listed.body)).not.toContain(image.toString('base64'));
  });

  it('does not expose a study session or its resources to another user', async () => {
    const owner = await bearer(app);
    const other = await bearer(app);
    const created = await request(app)
      .post('/api/study-sessions')
      .set('Authorization', owner)
      .send({})
      .expect(201);

    await request(app)
      .get(`/api/study-sessions/${created.body.sessionId}`)
      .set('Authorization', other)
      .expect(404);
  });

  it('accepts scanned or text PDF uploads and bounded UTF-8 notes as distinct resources', async () => {
    const owner = await bearer(app);
    const session = await request(app)
      .post('/api/study-sessions')
      .set('Authorization', owner)
      .send({})
      .expect(201);
    const id = session.body.sessionId as string;

    const pdf = await request(app)
      .post(`/api/study-sessions/${id}/resources`)
      .set('Authorization', owner)
      .attach('resource', pdfWithPages(2), { filename: 'lesson.pdf', contentType: 'application/pdf' })
      .expect(201);
    const notes = await request(app)
      .post(`/api/study-sessions/${id}/resources`)
      .set('Authorization', owner)
      .attach('resource', Buffer.from('A typed note for this study session.'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(201);

    expect(pdf.body.resource).toMatchObject({ mimeType: 'application/pdf', pageCount: 2 });
    expect(notes.body.resource).toMatchObject({ mimeType: 'text/plain', status: 'ready' });
    expect(JSON.stringify(notes.body)).not.toContain('A typed note');

    const tooManyPages = await request(app)
      .post(`/api/study-sessions/${id}/resources`)
      .set('Authorization', owner)
      .attach('resource', pdfWithPages(101), { filename: 'oversized.pdf', contentType: 'application/pdf' })
      .expect(400);
    expect(tooManyPages.body.error).toContain('Invalid PDF');
  });

  it('removes a resource and frees the slot for another upload', async () => {
    const owner = await bearer(app);
    const session = await request(app)
      .post('/api/study-sessions')
      .set('Authorization', owner)
      .send({})
      .expect(201);
    const path = `/api/study-sessions/${session.body.sessionId}/resources`;
    const upload = await request(app)
      .post(path)
      .set('Authorization', owner)
      .attach('resource', image, { filename: 'first.png', contentType: 'image/png' })
      .expect(201);
    await request(app)
      .delete(`${path}/${upload.body.resource.resourceId}`)
      .set('Authorization', owner)
      .expect(200);
    const remaining = await request(app)
      .get(`/api/study-sessions/${session.body.sessionId}`)
      .set('Authorization', owner)
      .expect(200);
    expect(remaining.body.resources).toEqual([]);
  });

  it('uses selected session resources for each follow-up without another upload', async () => {
    const solve = vi.fn().mockResolvedValue({
      directAnswer: 'The notes say chlorophyll captures sunlight.',
      stepByStepExplanation: ['The evidence names chlorophyll and sunlight.'],
      importantConcepts: ['Chlorophyll'],
      textbookReference: 'notes.txt · Lines 1–2',
      isAvailableInText: true,
      evidenceStatus: 'supported',
    });
    const appWithSolver = createApp(
      loadEnv({ NODE_ENV: 'test', ENABLE_DEMO_MODE: 'true', GEMINI_API_KEY: 'test-only' }),
      { studyQuestionSolver: { solve, summarize: vi.fn(async () => ({ summary: 'Chlorophyll captures sunlight for photosynthesis.', subject: 'Biology', topic: 'Photosynthesis' })) } }
    );
    const owner = await bearer(appWithSolver);
    const session = await request(appWithSolver)
      .post('/api/study-sessions')
      .set('Authorization', owner)
      .send({ context: { subject: 'Biology', chapter: 'Leaves' } })
      .expect(201);
    const resource = await request(appWithSolver)
      .post(`/api/study-sessions/${session.body.sessionId}/resources`)
      .set('Authorization', owner)
      .attach('resource', Buffer.from('Chlorophyll in green leaves captures the energy of sunlight.'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(201);
    const unusedResource = await request(appWithSolver)
      .post(`/api/study-sessions/${session.body.sessionId}/resources`)
      .set('Authorization', owner)
      .attach('resource', Buffer.from('Different chapter: ignore this source.'), {
        filename: 'different-notes.txt',
        contentType: 'text/plain',
      })
      .expect(201);

    for (const questionText of ['What does chlorophyll capture?', 'Why is sunlight important?']) {
      await request(appWithSolver)
        .post(`/api/study-sessions/${session.body.sessionId}/questions`)
        .set('Authorization', owner)
        .send({
          questionText,
          language: 'en',
          selectedResourceIds: [resource.body.resource.resourceId],
        })
        .expect(200);
    }
    expect(solve).toHaveBeenCalledTimes(2);
    expect(solve.mock.calls[0][0].resources[0].displayName).toBe('notes.txt');
    expect(solve.mock.calls[0][0].resources).toHaveLength(1);
    expect(
      (solve.mock.calls[0][0].resources as Array<{ resourceId: string }>).map(
        ({ resourceId }) => resourceId
      )
    ).not.toContain(unusedResource.body.resource.resourceId);
    expect(solve.mock.calls[1][0].resources[0].buffer.toString()).toContain('Chlorophyll');
    const persistedContext = await request(appWithSolver)
      .get(`/api/study-sessions/${session.body.sessionId}`)
      .set('Authorization', owner)
      .expect(200);
    expect(persistedContext.body.context).toMatchObject({ subject: 'Biology', chapter: 'Leaves' });
  });

  it('requires authentication before creating a session', async () => {
    await request(app).post('/api/study-sessions').send({}).expect(401);
  });
});

describe('study session store bounds', () => {
  it('expires idle sessions using a deterministic clock', () => {
    let now = 1_000;
    const store = createStudySessionStore(() => now);
    const session = store.create('owner');
    now += STUDY_SESSION_TTL_MS + 1;
    expect(() => store.get(session.sessionId, 'owner')).toThrow('Study session not found.');
    store.dispose();
  });

  it('enforces the resource-count and per-session byte caps', () => {
    const store = createStudySessionStore(() => 1_000);
    const session = store.create('owner');
    const resource = {
      displayName: 'notes.txt',
      mimeType: 'text/plain',
      sizeBytes: MAX_SESSION_BYTES / MAX_SESSION_RESOURCES,
      pageCount: null,
      buffer: Buffer.from('x'),
      text: 'x',
    };
    const ids = Array.from({ length: MAX_SESSION_RESOURCES }, () =>
      store.addResource(session.sessionId, 'owner', resource).resourceId
    );
    expect(() => store.addResource(session.sessionId, 'owner', resource)).toThrow(
      'A study session can contain at most five resources.'
    );
    store.removeResource(session.sessionId, 'owner', ids[0]);
    expect(() => store.addResource(session.sessionId, 'owner', resource)).not.toThrow();
    store.dispose();

    const byteStore = createStudySessionStore(() => 2_000);
    const byteSession = byteStore.create('owner');
    const larger = { ...resource, sizeBytes: 4 * 1024 * 1024 + 1 };
    for (let index = 0; index < 4; index += 1) {
      byteStore.addResource(byteSession.sessionId, 'owner', larger);
    }
    expect(() => byteStore.addResource(byteSession.sessionId, 'owner', larger)).toThrow(
      'The study session resource limit is 20 MB. Remove a resource to continue.'
    );
    byteStore.dispose();
  });
});
