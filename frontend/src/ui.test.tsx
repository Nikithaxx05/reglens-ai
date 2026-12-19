import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { percent, query } from './api';
import { Feedback, Pager, Status } from './ui';

describe('workspace components', () => {
  it('announces request errors accessibly', () => {
    const markup = renderToStaticMarkup(<Feedback error="Source unavailable."/>);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('Source unavailable.');
  });

  it('labels the current page boundaries', () => {
    const markup = renderToStaticMarkup(<Pager offset={0} total={15} onChange={() => {}}/>);
    expect(markup).toContain('1–12 of 15');
    expect(markup).toContain('disabled="">Previous');
  });

  it('labels the review status without relying on color', () => {
    expect(renderToStaticMarkup(<Status>approved</Status>)).toContain('>approved<');
  });
});

describe('API presentation', () => {
  it('encodes filters without introducing another query parameter', () => {
    expect(new URLSearchParams(query({ q: 'a&b', offset: 12 })).get('q')).toBe('a&b');
  });

  it('formats fractional similarity', () => {
    expect(percent(0.75)).toBe('75%');
  });
});
