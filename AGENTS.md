# VaaniPath — Agent Instructions

Permanent project instructions for all AI agents working in this repository:

1. **`PRD.md` is the source of truth.** Always align features, scope, UI/UX, and data models with [PRD.md](./PRD.md).
2. **Support English, Hindi, Hinglish, and Tamil throughout the application.** Every user-facing feature (UI, voice input, text questions, AI explanations, spoken answers, and quizzes) must support all four languages.
3. **Before every task, inspect and read relevant skills from `.agents/skills/`.**
4. **Use Superpowers skills for planning, coding, debugging, and testing** (e.g., `using-superpowers`, `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`).
5. **Use UI UX Pro Max, `design-system`, `brand`, and `ui-styling` skills for frontend development.**
6. **Follow modular TypeScript architecture and clean coding practices.** Keep frontend and backend concerns cleanly separated with small, single-purpose modules and shared/explicit types.
7. **Never expose Gemini API keys or Firebase secrets in frontend code.** All secret credentials and AI API calls must live strictly on the backend.
8. **Preserve existing working code.** Do not break or remove working functionality outside the scope of the current task.
9. **Test every major feature before declaring it complete.**
10. **Never claim verification without running the relevant checks** and observing their actual output.
