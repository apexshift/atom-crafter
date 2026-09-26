import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import {
  missingCoverageCount,
  entryPathFor,
  getWidgetUsage,
  getWidgetConformance,
} from '../src/catalogue/devIntelligence.ts';
import CompletionBanner from '../src/catalogue/CompletionBanner.tsx';
import DevIntelligencePanel from '../src/catalogue/DevIntelligencePanel.tsx';

let host: HTMLElement | null = null;
function mount(node: React.ReactNode): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  act(() => createRoot(host!).render(node));
  return host;
}
afterEach(() => {
  host?.remove();
  host = null;
});

describe('devIntelligence data layer', () => {
  describe('missingCoverageCount', () => {
    it('is a non-negative integer', () => {
      expect(typeof missingCoverageCount).toBe('number');
      expect(Number.isInteger(missingCoverageCount)).toBe(true);
      expect(missingCoverageCount).toBeGreaterThanOrEqual(0);
    });
  });

  describe('entryPathFor', () => {
    it('returns the src path for a known entry', () => {
      expect(entryPathFor('Button')).toBe('src/ui/Button');
    });

    it('returns undefined for an unknown entry name', () => {
      expect(entryPathFor('NonExistentWidget')).toBeUndefined();
    });
  });

  describe('getWidgetUsage', () => {
    it('returns usage data for Button with known count', () => {
      const usage = getWidgetUsage('Button');
      expect(usage).not.toBeNull();
      expect(usage!.count).toBe(12);
      expect(Array.isArray(usage!.importers)).toBe(true);
      expect(usage!.importers.length).toBe(usage!.count);
    });

    it('returns null for an unknown entry', () => {
      expect(getWidgetUsage('NonExistentWidget')).toBeNull();
    });

    it('returns usage data for InsertSearch', () => {
      const usage = getWidgetUsage('InsertSearch');
      expect(usage).not.toBeNull();
      expect(usage!.count).toBeGreaterThan(0);
    });
  });

  describe('getWidgetConformance', () => {
    it('returns a conformance result with pass boolean and problems array for a known entry', () => {
      const result = getWidgetConformance('Button');
      expect(result).not.toBeNull();
      expect(typeof result!.pass).toBe('boolean');
      expect(Array.isArray(result!.problems)).toBe(true);
    });

    it('returns null for an unknown entry (no false-positive green badge)', () => {
      expect(getWidgetConformance('NonExistentWidget')).toBeNull();
    });

    it('problems array items have rule, filename, line, message fields', () => {
      const result = getWidgetConformance('Button');
      expect(result).not.toBeNull();
      for (const problem of result!.problems) {
        expect(typeof problem.rule).toBe('string');
        expect(typeof problem.filename).toBe('string');
        expect(typeof problem.line).toBe('number');
        expect(typeof problem.message).toBe('string');
      }
    });

    it('pass is true when problems array is empty', () => {
      const result = getWidgetConformance('Button');
      expect(result).not.toBeNull();
      expect(result!.pass).toBe(result!.problems.length === 0);
    });
  });
});

describe('CompletionBanner', () => {
  it('renders the count of uncovered files', () => {
    const el = mount(<CompletionBanner count={42} />);
    expect(el.textContent).toContain('42');
    expect(el.querySelector('.catalogue-banner--incomplete')).not.toBeNull();
  });

  it('shows all-covered state when count is 0', () => {
    const el = mount(<CompletionBanner count={0} />);
    expect(el.querySelector('.catalogue-banner--complete')).not.toBeNull();
    expect(el.textContent).toContain('All files');
  });

  it('uses singular when count is 1', () => {
    const el = mount(<CompletionBanner count={1} />);
    expect(el.textContent).toContain('1 file ');
    expect(el.textContent).not.toContain('1 files');
  });
});

describe('DevIntelligencePanel', () => {
  const usage = { count: 3, importers: ['src/a.tsx', 'src/b.tsx', 'src/c.tsx'] };
  const conformancePass = { pass: true, problems: [] };
  const conformanceFail = {
    pass: false,
    problems: [{ rule: 'no-raw-colors' as const, filename: 'src/ui/Foo.tsx', line: 5, message: 'raw colour #fff' }],
  };

  it('renders three stat tiles', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    const stats = el.querySelectorAll('.catalogue-intel-stat');
    expect(stats.length).toBe(3);
  });

  it('shows usage count in the info bar', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    expect(el.textContent).toContain('3');
  });

  it('shows pass badge for passing conformance', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    expect(el.querySelector('.catalogue-intel-badge--pass')).not.toBeNull();
  });

  it('shows fail badge for failing conformance', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformanceFail} propsData={{}} />,
    );
    expect(el.querySelector('.catalogue-intel-badge--fail')).not.toBeNull();
  });

  it('shows neutral dash and no pass/fail badge when conformance is null', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={null} propsData={{}} />,
    );
    expect(el.querySelector('.catalogue-intel-badge--pass')).toBeNull();
    expect(el.querySelector('.catalogue-intel-badge--fail')).toBeNull();
    expect(el.textContent).toContain('—');
  });

  it('panel is collapsed by default', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    expect(el.querySelector('.catalogue-intel-panel')).toBeNull();
    expect(el.querySelector('.catalogue-intel-bar')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('expands panel when info bar is clicked', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    act(() => {
      (el.querySelector('.catalogue-intel-bar') as HTMLButtonElement).click();
    });
    expect(el.querySelector('.catalogue-intel-panel')).not.toBeNull();
    expect(el.querySelector('.catalogue-intel-bar')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('collapses panel on second click', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    act(() => { (el.querySelector('.catalogue-intel-bar') as HTMLButtonElement).click(); });
    act(() => { (el.querySelector('.catalogue-intel-bar') as HTMLButtonElement).click(); });
    expect(el.querySelector('.catalogue-intel-panel')).toBeNull();
  });

  it('expanded panel shows importers list', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={{}} />,
    );
    act(() => { (el.querySelector('.catalogue-intel-bar') as HTMLButtonElement).click(); });
    const importerItems = el.querySelectorAll('.catalogue-intel-importers li');
    expect(importerItems.length).toBe(3);
  });

  it('expanded panel shows violation lines for failing conformance', () => {
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformanceFail} propsData={{}} />,
    );
    act(() => { (el.querySelector('.catalogue-intel-bar') as HTMLButtonElement).click(); });
    const problems = el.querySelectorAll('.catalogue-intel-problems li');
    expect(problems.length).toBe(1);
    expect(problems[0].textContent).toContain('src/ui/Foo.tsx:5');
  });

  it('shows props table when propsData provided', () => {
    const propsData = {
      label: { description: 'The label', defaultValue: { value: '"Click"' }, required: false, type: { name: 'string' } },
      disabled: { description: 'Disable the button', defaultValue: null, required: false, type: { name: 'boolean' } },
    };
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={propsData} />,
    );
    act(() => { (el.querySelector('.catalogue-intel-bar') as HTMLButtonElement).click(); });
    const rows = el.querySelectorAll('.catalogue-intel-table tbody tr');
    expect(rows.length).toBe(2);
    expect(el.textContent).toContain('label');
    expect(el.textContent).toContain('disabled');
  });

  it('shows props count in info bar', () => {
    const propsData = {
      label: { description: '', defaultValue: null, required: true, type: { name: 'string' } },
      icon: { description: '', defaultValue: null, required: false, type: { name: 'ReactNode' } },
    };
    const el = mount(
      <DevIntelligencePanel entryName="Foo" usage={usage} conformance={conformancePass} propsData={propsData} />,
    );
    // The Props stat tile should show "2"
    const stats = el.querySelectorAll('.catalogue-intel-stat');
    const propsStatValue = stats[2]?.querySelector('.catalogue-intel-stat-value');
    expect(propsStatValue?.textContent).toBe('2');
  });
});
