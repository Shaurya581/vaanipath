// Distinguish deployment configuration from provider failures without exposing the SDK error.
export class MissingAiConfiguration extends Error {}

// The provider answered, but the quiz broke one of our rules. Only the rule name is kept.
export class InvalidQuizContent extends Error {
  constructor(readonly rule: string) {
    super('Invalid quiz content');
  }
}
