# PRODUCT REQUIREMENTS DOCUMENT (PRD)
# VaaniPath – Voice-First AI Study Assistant

**Version:** 1.1  
**Developer:** Shaurya Srivastav  
**Project:** Gemini 4 Sprints  
**Platform:** Responsive Web Application

## 1. Product Overview

VaaniPath is a voice-first, multilingual AI study assistant designed to help students understand textbook concepts in the language they are most comfortable with.

Students can photograph a textbook page, ask questions using voice or text, and receive simple, step-by-step explanations grounded in their textbook.

The application will support four languages:

- English
- Hindi
- Hinglish
- Tamil

Google Gemini will power textbook understanding, question answering, quiz generation and AI-based learning assistance.

## 2. Problem Statement

Students studying through English-medium textbooks often struggle because:
- They understand concepts better in their regional language.
- They may not have someone at home to explain difficult topics.
- Generic AI chatbots sometimes provide answers outside their prescribed syllabus.
- Typing questions in English can be difficult for some students.

VaaniPath solves this through voice-first, multilingual and textbook-grounded learning.

## 3. Target Users

**Students**
- Classes 6–10.
- NCERT and state-board students.
- Students comfortable with English, Hindi, Hinglish or Tamil.

**Teachers and Volunteers**
- School teachers.
- NGO education volunteers.
- Community learning coordinators.

## 4. Core Features

### Module 1: Student Dashboard

- Welcome screen.
- Language selection.
- Textbook photo upload.
- Voice and text question input.
- Recent questions.
- Quiz access.
- Learning history.

### Module 2: Textbook Image Processing

Students can:
- Upload textbook photographs.
- Capture photographs using their camera.
- Preview and remove images.
- Submit pages for AI processing.

Requirements:
- Support JPG, JPEG and PNG.
- Validate file type and size.
- Send images securely to the backend.
- Use Gemini multimodal capabilities to understand textbook content.
- Identify relevant paragraphs and concepts.

### Module 3: Voice-Based Question Input

Students can ask questions through their microphone.

Supported languages:
- English
- Hindi
- Hinglish
- Tamil

Requirements:
- Microphone activation.
- Recording indicator.
- Start and stop recording.
- Speech-to-text conversion.
- Display recognised text.
- Allow editing before submission.
- Support text-based questions as an alternative.

### Module 4: Gemini AI Doubt Solver

Input:
- Uploaded textbook photograph.
- Student question.
- Selected language.
- Class and chapter information.

Processing:
- Understand textbook content.
- Understand the student's question.
- Identify relevant information.
- Generate a textbook-grounded answer.
- Simplify explanations according to class level.

Output:
- Direct answer.
- Step-by-step explanation.
- Important concepts.
- Relevant textbook paragraph or page reference.
- Response in the selected language.

Important rules:
- Prioritise uploaded textbook content.
- Never invent textbook references.
- Clearly communicate when information is unavailable.
- Use simple, age-appropriate language.
- Maintain the meaning of scientific and academic terms.

### Module 5: Text-to-Speech

Convert AI-generated answers into spoken explanations.

Requirements:
- Gemini text-to-speech integration.
- English, Hindi and Tamil speech support, subject to available voice capabilities.
- Hinglish-friendly speech output.
- Play, pause and replay controls.
- Display written answers alongside audio.
- Handle unsupported voice configurations gracefully.

### Module 6: Quick Quiz

After each learning session, generate three questions.

Requirements:
- Generate three chapter-related questions.
- Use structured JSON output.
- Support multiple-choice questions.
- Display four answer options.
- Support all four selected languages.
- Evaluate student answers.
- Display correct answers and explanations.
- Show final score.

### Module 7: Teacher Dashboard

Display:
- Total questions asked.
- Most frequently asked doubts.
- Chapter-wise doubt distribution.
- Commonly misunderstood concepts.
- Recent student questions.

Store information using Firebase Firestore.

Use anonymised demonstration data for the initial prototype.

## 5. Language Support Requirements

Language selection must be available throughout the student experience.

| Feature | Supported languages |
|---|---|
| Interface | English, Hindi, Hinglish, Tamil |
| Voice input | English, Hindi, Hinglish, Tamil |
| Text questions | English, Hindi, Hinglish, Tamil |
| AI explanations | English, Hindi, Hinglish, Tamil |
| Spoken answers | English, Hindi, Hinglish, Tamil, subject to voice availability |
| Quizzes | English, Hindi, Hinglish, Tamil |

Additional requirements:
- Students can change languages at any time.
- The AI should respond in the selected language.
- Hinglish responses should naturally combine Hindi and English.
- Scientific terms should remain understandable.
- Language selection should not change the underlying textbook content.

## 6. Technology Stack

**Frontend**
- React.js
- Vite
- Tailwind CSS
- TypeScript
- Lucide React

**AI**
- Google Gemini API.
- Gemini Live API.
- Gemini text-to-speech.
- Gemini structured output.

**Backend**
- Node.js.
- Express.js.
- REST APIs.

**Database and Authentication**
- Firebase Authentication.
- Cloud Firestore.

**Deployment**
- Firebase Hosting.
- Google Cloud Run.

## 7. System Architecture

Student Interface  
↓  
React Frontend  
↓  
Node.js / Express Backend  
↓  
Gemini API  
↓  
Textbook Understanding and AI Answer  
↓  
Text-to-Speech and Quiz Generation  
↓  
Firebase Firestore  
↓  
Student Results and Teacher Dashboard

All secret API keys must remain on the backend.

## 8. UI/UX Requirements

**Design Theme**
- Primary: Navy Blue.
- Secondary: Teal.
- Background: Warm White.
- Accent: Soft Yellow.

**Design Principles**
- Modern and professional.
- Mobile-first responsive design.
- Simple navigation.
- Large buttons.
- Easy microphone access.
- Readable fonts.
- Clear language selector.
- Accessible interface for students.

**Required Pages**
1. Landing Page.
2. Student Dashboard.
3. Doubt Solver.
4. AI Answer Page.
5. Quiz Page.
6. Teacher Dashboard.
7. Login and Authentication.

## 9. Database Requirements

Suggested Firestore collections:

**users**
- userId
- name
- role
- preferredLanguage
- class
- createdAt

**questions**
- questionId
- userId
- chapterId
- questionText
- language
- textbookReference
- aiResponse
- createdAt

**quizzes**
- quizId
- chapterId
- questions
- userId
- score
- language
- createdAt

**chapters**
- chapterId
- class
- subject
- chapterName
- textbookInformation

## 10. MVP Scope

The first prototype will focus on:

**NCERT Class 7 Science – Chapter 1: Nutrition in Plants.**

The MVP must demonstrate:

1. Textbook photograph upload.
2. Voice and text question input.
3. Support for English, Hindi, Hinglish and Tamil.
4. Textbook-grounded AI explanations.
5. Relevant textbook references.
6. Spoken AI answers.
7. Three-question quizzes.
8. Saving student doubts.
9. Teacher dashboard with common doubts.

## 11. Non-Functional Requirements

**Performance**
- Fast and responsive UI.
- Loading indicators.
- Optimised image uploads.

**Security**
- Protected API credentials.
- File validation.
- Firebase authentication.
- Role-based access.
- Minimal student data collection.

**Reliability**
- Error handling.
- Retry functionality.
- Microphone permission handling.
- Structured AI response validation.

**Accessibility**
- Mobile compatibility.
- Readable text.
- Simple language.
- Easy voice interaction.

## 12. Development Roadmap

**Phase 1: Frontend**
- React + Vite setup.
- UI development.
- Student dashboard.
- Teacher dashboard.
- Language selector.

**Phase 2: Gemini Integration**
- Backend setup.
- Gemini API connection.
- Image understanding.
- Contextual question answering.
- Textbook references.

**Phase 3: Multilingual Voice**
- Microphone integration.
- Speech recognition.
- English, Hindi, Hinglish and Tamil support.
- Text-to-speech.

**Phase 4: Quiz System**
- Three-question generation.
- Structured output.
- Answer evaluation.
- Score display.

**Phase 5: Firebase**
- Authentication.
- Database integration.
- Question storage.
- Teacher dashboard data.

**Phase 6: Testing and Deployment**
- Test all four languages.
- Test image understanding.
- Test voice responses.
- Test quizzes.
- Deploy frontend and backend.

## 13. Acceptance Criteria

The MVP is successful when:

- Students can upload textbook photographs.
- Students can ask questions using voice or text.
- All four languages are supported.
- AI generates understandable textbook-grounded answers.
- Answers contain verifiable references.
- Spoken answers work in supported languages.
- Three quiz questions can be generated and evaluated.
- Student doubts are saved.
- Teachers can view common doubts.
- The application works on desktop and mobile.

## 14. Future Enhancements

- More NCERT and state-board chapters.
- Additional Indian languages.
- Personalised learning recommendations.
- Student progress tracking.
- Teacher-uploaded learning material.
- Offline learning support.
- Real-time Gemini Live conversations.
- Parent progress reports.

## 15. Expected Outcome

VaaniPath aims to make quality educational support more accessible through multilingual and multimodal AI.

The complete learning cycle:

**Photograph → Ask → Understand → Listen → Practise → Improve**

The objective is to create a learning companion that understands what students study and explains it in the language they prefer.