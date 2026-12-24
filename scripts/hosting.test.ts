import { describe, expect, it } from 'vitest';
import settings from '../data/settings.json';
import firebase from '../firebase.json';
import page from '../index.html?raw';
import { headersFor, pagePolicy } from './hosting';

describe('the hosting setup', () => {
  it('lets the browser keep hashed files, and check for a new version every time', () => {
    expect(headersFor('/assets/index-abc.js').get('Cache-Control')).toContain('immutable');
    for (const path of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) {
      expect(headersFor(path).get('Cache-Control'), path).toBe('no-cache');
    }
  });

  it('never sets the same header twice, so the order of the rules does not matter', () => {
    for (const path of ['/', '/sw.js', '/manifest.webmanifest', '/assets/index-abc.js']) {
      const keys = firebase.hosting[0]!.headers
        .filter(({ source }) => (source.endsWith('**') ? path.startsWith(source.slice(0, -2)) : source === path))
        .flatMap(({ headers }) => headers.map(({ key }) => key));
      expect(new Set(keys).size, path).toBe(keys.length);
    }
  });

  it('forbids inline code, and the page has none', () => {
    const policy = headersFor('/').get('Content-Security-Policy')!;
    expect(policy).not.toContain('unsafe');
    expect(page).not.toMatch(/\sstyle=|<style|\son\w+=|<script(?![^>]*\ssrc=)/);
  });

  it('keeps the same policy in the page, for hosts that send no headers', () => {
    const inPage = pagePolicy().split('; ');
    const sent = headersFor('/').get('Content-Security-Policy')!.split('; ');
    expect(sent.filter((rule) => !inPage.includes(rule))).toEqual(["frame-ancestors 'none'"]);
  });

  it('has settings that make sense together', () => {
    if (settings.siteUrl !== '') expect(settings.siteUrl).toMatch(/^https:\/\/.+\/$/);
    if (settings.enableAnalytics) expect(settings.analyticsId).toMatch(/^G-[A-Z0-9]+$/);
  });
});
