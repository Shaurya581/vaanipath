import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, FileText, ImagePlus, LoaderCircle, Trash2, X } from 'lucide-react';
import { PageShell } from '../components/layout/PageShell';
import { VoiceRecorder } from '../components/doubt/VoiceRecorder';
import { NoteReader } from '../components/doubt/NoteReader';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiClient } from '../services/apiClient';
import { failureKey, latestAnswer } from '../services/useHistory';
import type { LanguageCode } from '../types';

type ReadyResource = {
  resourceId: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  status: 'ready';
  createdAt: string;
  progress: 100;
  previewUrl?: string;
  file?: File;
};
type UploadRow = {
  localId: string;
  displayName: string;
  mimeType: string;
  status: 'uploading' | 'validating' | 'error';
  progress: number;
  previewUrl?: string;
  error?: string;
};
type ResourceRow = ReadyResource | UploadRow;

const SAMPLE_NOTES_FILE = 'sample-notes.txt';
const MAX_RESOURCE_BYTES = 8 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'application/pdf', 'text/plain']);

function validFile(file: File) {
  const extension = file.name.toLowerCase().split('.').pop();
  const mime = file.type || ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf', txt: 'text/plain' } as Record<string, string>)[extension ?? ''];
  return Boolean(mime && ACCEPTED_TYPES.has(mime) && file.size > 0 && file.size <= MAX_RESOURCE_BYTES);
}

function isReady(resource: ResourceRow): resource is ReadyResource {
  return resource.status === 'ready';
}

function studyContext(values: { classLevel: string; subject: string; board: string; chapter: string }) {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()])
  ) as { classLevel?: string; subject?: string; board?: string; chapter?: string };
}

export function DoubtSolverPage() {
  const { token, user, sampleAnswers } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const objectUrls = useRef(new Set<string>());
  const sessionKey = user?.userId ? `vaani_study_session_${user.userId}` : '';
  const [sessionId, setSessionId] = useState('');
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [resourceSummary, setResourceSummary] = useState<{ summary: string; subject: string; topic: string } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [question, setQuestion] = useState('');
  const [focus, setFocus] = useState('');
  const [typedNotes, setTypedNotes] = useState('');
  const [context, setContext] = useState({ classLevel: '', subject: '', board: '', chapter: '' });
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    if (!token || !sessionKey) {
      setSessionLoading(false);
      return;
    }
    const existing = sessionStorage.getItem(sessionKey) ?? '';
    if (!existing) {
      setSessionId('');
      setResources([]);
      setSelectedIds([]);
      setSessionLoading(false);
      return;
    }
    let current = true;
    setSessionLoading(true);
    apiClient
      .getStudySession(token, existing)
      .then((session) => {
        if (!current) return;
        setSessionId(session.sessionId);
        setContext({
          classLevel: session.context.classLevel ?? '',
          subject: session.context.subject ?? '',
          board: session.context.board ?? '',
          chapter: session.context.chapter ?? '',
        });
        setResources(session.resources.map((resource) => ({ ...resource, progress: 100 })));
        setSelectedIds(session.resources.map((resource) => resource.resourceId));
      })
      .catch(() => {
        if (!current) return;
        sessionStorage.removeItem(sessionKey);
        setSessionId('');
        setResources([]);
        setSelectedIds([]);
      })
      .finally(() => {
        if (current) setSessionLoading(false);
      });
    return () => {
      current = false;
    };
  }, [token, sessionKey]);

  const readyResources = useMemo(() => resources.filter(isReady), [resources]);
  const selectedReady = readyResources.filter((resource) => selectedIds.includes(resource.resourceId));
  const selectedResourceKey = selectedReady.map((resource) => resource.resourceId).join('|');
  const readyBytes = readyResources.reduce((sum, resource) => sum + resource.sizeBytes, 0);

  useEffect(() => {
    if (!token || !sessionId || !selectedResourceKey || sessionLoading) {
      setResourceSummary(null);
      setSummaryLoading(false);
      return;
    }
    let current = true;
    setResourceSummary(null);
    setSummaryError('');
    setSummaryLoading(true);
    apiClient.summarizeStudyResources(token, sessionId, language as LanguageCode, selectedResourceKey.split('|'))
      .then((summary) => { if (current) setResourceSummary(summary); })
      .catch((cause) => { if (current) setSummaryError(failureKey(cause)); })
      .finally(() => { if (current) setSummaryLoading(false); });
    return () => { current = false; };
  }, [token, sessionId, sessionLoading, selectedResourceKey, language]);

  async function ensureSession() {
    if (!token) throw new Error('common.errorGeneric');
    if (sessionId) return sessionId;
    const session = await apiClient.createStudySession(token, {});
    if (!active.current) return session.sessionId;
    sessionStorage.setItem(sessionKey, session.sessionId);
    setSessionId(session.sessionId);
    return session.sessionId;
  }

  async function addFiles(files: File[]): Promise<boolean> {
    if (!files.length || !token || sending) return false;
    let allSucceeded = true;
    const localPending = resources.filter((resource) => !isReady(resource)).length;
    const selected = files.slice(0, Math.max(0, 5 - readyResources.length - localPending));
    if (selected.length < files.length) {
      setError('errors.PAYLOAD_TOO_LARGE');
      allSucceeded = false;
    }
    if (!selected.length) {
      setError('errors.PAYLOAD_TOO_LARGE');
      return false;
    }
    let accumulatedBytes = readyBytes;
    for (const file of selected) {
      if (!validFile(file)) {
        setError('doubtSolver.invalidFile');
        allSucceeded = false;
        continue;
      }
      if (accumulatedBytes + file.size > 20 * 1024 * 1024) {
        setError('errors.PAYLOAD_TOO_LARGE');
        allSucceeded = false;
        continue;
      }
      accumulatedBytes += file.size;
      const extension = file.name.toLowerCase().split('.').pop();
      const mimeType = file.type || ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf', txt: 'text/plain' } as Record<string, string>)[extension ?? ''];
      const uploadFile = mimeType === file.type ? file : new File([file], file.name, { type: mimeType });
      const previewUrl = mimeType.startsWith('image/') ? URL.createObjectURL(uploadFile) : undefined;
      if (previewUrl) objectUrls.current.add(previewUrl);
      const localId = crypto.randomUUID();
      const local: UploadRow = {
        localId,
        displayName: file.name,
        mimeType,
        status: 'uploading',
        progress: 0,
        ...(previewUrl ? { previewUrl } : {}),
      };
      setResources((current) => [...current, local]);
      setError('');
      try {
        const id = await ensureSession();
        setResources((current) => current.map((row) => 'localId' in row && row.localId === localId ? { ...row, status: 'validating', progress: 100 } : row));
        const result = await apiClient.uploadStudyResource(token, id, uploadFile, (progress) => {
          setResources((current) => current.map((row) => 'localId' in row && row.localId === localId ? { ...row, progress, status: progress >= 100 ? 'validating' : 'uploading' } : row));
        });
        setResources((current) => current.map((row) => 'localId' in row && row.localId === localId ? { ...result.resource, progress: 100, file: uploadFile, ...(previewUrl ? { previewUrl } : {}) } : row));
        setSelectedIds((current) => [...new Set([...current, result.resource.resourceId])]);
      } catch (cause) {
        setResources((current) => current.map((row) => 'localId' in row && row.localId === localId ? { ...row, status: 'error', error: failureKey(cause) } : row));
        allSucceeded = false;
      }
    }
    return allSucceeded;
  }

  async function addTypedNotes() {
    const content = typedNotes.trim();
    if (!content) return;
    if (await addFiles([new File([content], 'typed-notes.txt', { type: 'text/plain' })])) {
      setTypedNotes('');
    }
  }

  async function removeResource(resource: ResourceRow) {
    if (isReady(resource) && token && sessionId) {
      try {
        await apiClient.removeStudyResource(token, sessionId, resource.resourceId);
      } catch (cause) {
        setError(failureKey(cause));
        return;
      }
      setSelectedIds((current) => current.filter((id) => id !== resource.resourceId));
    }
    if (resource.previewUrl) {
      URL.revokeObjectURL(resource.previewUrl);
      objectUrls.current.delete(resource.previewUrl);
    }
    setResources((current) => current.filter((item) =>
      isReady(resource)
        ? !isReady(item) || item.resourceId !== resource.resourceId
        : isReady(item) || item.localId !== resource.localId
    ));
  }

  async function startNewSession() {
    if (sessionId && token) {
      await apiClient.closeStudySession(token, sessionId).catch(() => undefined);
    }
    if (sessionKey) sessionStorage.removeItem(sessionKey);
    resources.forEach((resource) => {
      if (resource.previewUrl) URL.revokeObjectURL(resource.previewUrl);
    });
    setSessionId('');
    setResources([]);
    setSelectedIds([]);
    setQuestion('');
    setTypedNotes('');
    setFocus('');
    setContext({ classLevel: '', subject: '', board: '', chapter: '' });
    setError('');
  }

  const blocked = busy || sending || sessionLoading || !question.trim() || question.length > 1000 || !selectedReady.length;
  async function submit() {
    if (!token || blocked) return;
    setSending(true);
    setError('');
    try {
      const answer = await apiClient.solveStudyQuestion(token, sessionId, {
        questionText: question.trim(),
        language: language as LanguageCode,
        selectedResourceIds: selectedReady.map((resource) => resource.resourceId),
        ...(focus.trim() ? { focus: focus.trim() } : {}),
        context: studyContext(context),
      });
      if (!active.current) return;
      if (answer.userId !== user?.userId) throw new Error('Mismatched answer owner');
      latestAnswer.set(token, answer);
      navigate('/answer/' + encodeURIComponent(answer.questionId));
    } catch (cause) {
      setError(failureKey(cause));
      setSending(false);
    }
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl space-y-7">
        <header className="max-w-3xl">
          <h1 className="study-title">{t('doubtSolver.title')}</h1>
          <p className="text-muted mt-2 leading-relaxed">{t('doubtSolver.subtitle')}</p>
        </header>

        <form onSubmit={(event) => { event.preventDefault(); void submit(); }} className="space-y-6">
          <fieldset disabled={sending} className="space-y-6 min-w-0">
            <section className="study-panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="study-heading">{t('doubtSolver.contextLabel')}</h2>
                </div>
                {sessionId && (
                  <button type="button" className="study-outline min-h-11" onClick={() => void startNewSession()}>
                    <X aria-hidden="true" />{t('doubtSolver.newSession')}
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {([
                  ['classLevel', 'classLevelLabel'],
                  ['subject', 'subjectLabel'],
                  ['board', 'boardLabel'],
                  ['chapter', 'chapterLabel'],
                ] as const).map(([key, label]) => (
                  <label className="block min-w-0" key={key}>
                    <span className="text-sm font-semibold">{t(`doubtSolver.${label}`)}</span>
                    <input
                      className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-dark"
                      maxLength={key === 'classLevel' ? 40 : key === 'chapter' ? 120 : 80}
                      value={context[key]}
                      onChange={(event) => setContext((current) => ({ ...current, [key]: event.target.value }))}
                    />
                  </label>
                ))}
              </div>
            </section>

            <section className="study-panel space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="study-heading">{t('doubtSolver.resourcesTitle')}</h2>
                <span className="text-sm text-muted">{readyResources.length} / 5</span>
              </div>
              <p className="text-sm text-muted">{t('doubtSolver.resourceFormatHelp')}</p>
              <input
                ref={fileInput}
                className="sr-only"
                type="file"
                multiple
                accept="image/jpeg,image/png,application/pdf,text/plain,.jpg,.jpeg,.png,.pdf,.txt"
                onChange={(event) => {
                  void addFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = '';
                }}
              />
              <button
                type="button"
                className="min-h-14 w-full rounded-lg border border-dashed border-teal-dark bg-teal-50 px-4 py-3 text-left font-semibold text-teal-dark hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-dark disabled:opacity-50"
                disabled={resources.length >= 5 || sessionLoading}
                onClick={() => fileInput.current?.click()}
              >
                <span className="inline-flex items-center gap-2"><ImagePlus aria-hidden="true" />{t('doubtSolver.addResources')}</span>
              </button>
              {sampleAnswers && (
                <button
                  type="button"
                  className="study-outline min-h-11"
                  disabled={
                    resources.length >= 5 ||
                    sessionLoading ||
                    resources.some((resource) => resource.displayName === SAMPLE_NOTES_FILE)
                  }
                  onClick={() =>
                    void addFiles([
                      new File([t('doubtSolver.sampleNotesText')], SAMPLE_NOTES_FILE, { type: 'text/plain' }),
                    ])
                  }
                >
                  <FileText aria-hidden="true" />{t('doubtSolver.sampleNotes')}
                </button>
              )}
              {resources.length === 0 ? <p className="text-sm text-muted">{t('doubtSolver.resourceEmpty')}</p> : (
                <ul className="divide-y divide-border">
                  {resources.map((resource) => {
                    const ready = isReady(resource);
                    const id = ready ? resource.resourceId : resource.localId;
                    return (
                      <li className="flex flex-wrap min-w-0 items-center gap-3 py-3" key={id}>
                        {resource.previewUrl ? (
                          <img src={resource.previewUrl} alt={t('doubtSolver.imagePreview')} className="h-12 w-12 shrink-0 rounded-md border border-border object-cover" />
                        ) : <FileText aria-hidden="true" className="h-6 w-6 shrink-0 text-teal-dark" />}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium" title={resource.displayName}>{resource.displayName}</p>
                          {ready ? (
                            <label className="mt-1 flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(resource.resourceId)}
                                onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, resource.resourceId] : current.filter((value) => value !== resource.resourceId))}
                              />
                              <span>{t('doubtSolver.resourceSelected')}</span>
                              <span className="text-sm text-muted">{t('doubtSolver.resourceReady')}</span>
                              {resource.pageCount && <span className="text-muted">· {resource.pageCount} {t('doubtSolver.pageCount')}</span>}
                            </label>
                          ) : (
                            <div className="mt-1" aria-live="polite">
                              <p className={resource.status === 'error' ? 'text-sm text-red-700' : 'text-sm text-muted'}>
                                {resource.status === 'error' ? t(resource.error ?? 'doubtSolver.resourceFailed') : t(resource.status === 'validating' ? 'doubtSolver.resourceValidating' : 'doubtSolver.resourceUploading')}
                              </p>
                              {resource.status !== 'error' && <progress className="mt-1 h-1.5 w-full accent-teal-dark" aria-label={t('doubtSolver.resourceProgress')} value={resource.progress} max={100} />}
                            </div>
                          )}
                        </div>
                        <button type="button" className="study-outline min-h-11 shrink-0 px-3" aria-label={`${t('doubtSolver.removeResource')}: ${resource.displayName}`} onClick={() => void removeResource(resource)}>
                          {resource.status === 'uploading' || resource.status === 'validating' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                        </button>
                        {ready && resource.file?.type.startsWith('image/') && (
                          <details className="basis-full pl-14">
                            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-teal-dark">{t('reader.read')}</summary>
                            <NoteReader
                              file={resource.file}
                              disabled={sending}
                              onRead={() => undefined}
                              append={(passage) => {
                                const next = typedNotes ? `${typedNotes}\n${passage}` : passage;
                                if (next.length > 64000) return false;
                                setTypedNotes(next);
                                return true;
                              }}
                            />
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {selectedReady.length > 0 && (
                <aside className="study-panel space-y-2" aria-live="polite">
                  <h3 className="font-semibold">{t('doubtSolver.summaryTitle')}</h3>
                  {summaryLoading ? <p className="text-sm text-muted">{t('doubtSolver.summaryLoading')}</p> : null}
                  {resourceSummary && <>
                    <p className="leading-relaxed">{resourceSummary.summary}</p>
                    {(resourceSummary.subject || resourceSummary.topic) && (
                      <p className="text-sm text-muted">
                        {resourceSummary.subject ? `${t('doubtSolver.summarySubject')}: ${resourceSummary.subject}` : ''}
                        {resourceSummary.subject && resourceSummary.topic ? ' · ' : ''}
                        {resourceSummary.topic ? `${t('doubtSolver.summaryTopic')}: ${resourceSummary.topic}` : ''}
                      </p>
                    )}
                  </>}
                  {summaryError && <p role="status" className="text-sm text-muted">{t(summaryError)}</p>}
                </aside>
              )}

              <div className="border-t border-border pt-4 space-y-3">
                <label htmlFor="typed-notes" className="text-sm font-semibold">{t('doubtSolver.notesLabel')}</label>
                <textarea id="typed-notes" maxLength={64000} rows={3} value={typedNotes} onChange={(event) => setTypedNotes(event.target.value)} placeholder={t('doubtSolver.notesPlaceholder')} className="w-full rounded-lg border border-border bg-white p-3 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-dark" />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-muted">{typedNotes.length} / 64,000</span>
                  <button type="button" className="study-outline min-h-11" disabled={!typedNotes.trim() || typedNotes.length > 64000 || readyResources.length >= 5} onClick={() => void addTypedNotes()}>
                    {t('doubtSolver.addNotes')}
                  </button>
                </div>
              </div>
            </section>

            <section className="study-panel space-y-4">
              <label htmlFor="question" className="study-heading block">{t('doubtSolver.questionLabel')}</label>
              <VoiceRecorder onBusy={setBusy} onText={(value) => setQuestion((old) => (old ? old + ' ' + value : value))} />
              <textarea
                id="question"
                rows={4}
                maxLength={1000}
                aria-describedby="question-count"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder={t('doubtSolver.questionPlaceholder')}
                className="w-full rounded-lg border border-border bg-white p-4 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-dark"
              />
              <p id="question-count" className="text-sm text-muted">{question.length} / 1000</p>
              <label htmlFor="question-focus" className="block text-sm font-semibold">{t('doubtSolver.focusLabel')}</label>
              <input id="question-focus" maxLength={200} value={focus} onChange={(event) => setFocus(event.target.value)} placeholder={t('doubtSolver.focusPlaceholder')} className="w-full rounded-lg border border-border bg-white px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-dark" />
              {error && <p role="alert" className="text-red-700">{t(error)}</p>}
              <button type="submit" className="study-action w-full" disabled={blocked}>
                <span aria-live="polite">{t(sending ? 'doubtSolver.solving' : 'doubtSolver.submitBtn')}</span>
                <ArrowRight aria-hidden="true" />
              </button>
            </section>
          </fieldset>
        </form>
      </div>
    </PageShell>
  );
}
