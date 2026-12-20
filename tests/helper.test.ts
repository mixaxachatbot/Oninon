import { describe, expect, it } from 'vitest';
import { HELPER_QUESTIONS, answerErrorQuestion } from '../src/lib/helper';
import type { LoggedError } from '../src/lib/errorLog';

const error = (message: string): LoggedError => ({
  id: 'test',
  message,
  source: 'manual',
  page: 'studio',
  time: Date.now(),
});

describe('answerErrorQuestion', () => {
  it('returns a reply with a title, body and follow-ups for every suggested question', () => {
    for (const question of HELPER_QUESTIONS) {
      const reply = answerErrorQuestion(question, {
        page: 'errors',
        platform: 'Windows 11 1.0.0 desktop',
        isDesktop: true,
        recentErrors: [],
      });
      expect(reply.title.length).toBeGreaterThan(3);
      expect(reply.body.length).toBeGreaterThan(0);
      expect(reply.followUps.length).toBeGreaterThan(0);
    }
  });

  it('matches wallpaper apply problems and mentions the platform', () => {
    const reply = answerErrorQuestion('Set wallpaper failed', {
      page: 'explore',
      platform: 'Ubuntu 24.04 1.0.0 desktop',
      isDesktop: true,
      recentErrors: [error('gsettings failed: schema not found')],
    });
    expect(reply.title.toLowerCase()).toContain('wallpaper');
    expect(reply.body.join(' ')).toContain('Ubuntu 24.04 1.0.0 desktop');
    expect(reply.body.join(' ')).toContain('gsettings failed: schema not found');
  });

  it('matches upload and export problems', () => {
    expect(answerErrorQuestion('My image upload is too large', {}).title.toLowerCase()).toContain(
      'image',
    );
    expect(answerErrorQuestion('Export failed', {}).title.toLowerCase()).toContain('export');
  });

  it('matches update, sign-in and rendering problems', () => {
    expect(answerErrorQuestion('The update will not install', {}).title.toLowerCase()).toContain(
      'update',
    );
    expect(answerErrorQuestion('Sign in with Google failed', {}).title.toLowerCase()).toContain(
      'sign',
    );
    expect(answerErrorQuestion('The scene renders black', {}).title.toLowerCase()).toMatch(
      /screen|black|render|preview/,
    );
  });

  it('falls back to a generic answer and includes recent errors', () => {
    const reply = answerErrorQuestion('Something odd happened yesterday', {
      page: 'library',
      recentErrors: [error('QuotaExceededError: storage full')],
    });
    expect(reply.body.join(' ')).toContain('QuotaExceededError');
    expect(reply.followUps.length).toBeGreaterThan(0);
  });
});
