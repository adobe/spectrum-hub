import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  normalizeName,
  swcTagToPascal,
  canonicalNameForSwc,
  canonicalNameForFigma,
  canonicalNameForRsp,
  joinRosters,
  filterRoster,
  swcComponentTags,
  excludeInternalSwc,
  toIndexStatus,
  readSecondaries,
  applySecondaries,
  applyOverrides,
  buildIndex,
  buildComponentSlices,
  buildImplComponentNames,
  statusLegend,
} from '../../deps/build-status-index.js';
import { STATUSES } from '../../scripts/utils/status-model.js';
import { FIGMA_SOURCES } from '../../scripts/utils/figma-sources.js';

function webDesign(name, figmaPageId) {
  const source = FIGMA_SOURCES.find(({ id }) => id === 's2-web');
  return {
    name, figmaPageId, source: source.id, platform: source.platform, figmaFile: source.fileKey,
  };
}

describe('SWC pattern status pipeline', () => {
  const components = {
    button: 'components/button',
    'conversation-thread': 'patterns/ai-toolkit/conversation-thread',
    'message-sources': 'patterns/ai-toolkit/message-sources',
    'response-status-step': 'patterns/ai-toolkit/response-status/response-status-step',
    'suggestion-item': 'patterns/ai-toolkit/suggestion-item',
    'internal-helper': 'patterns/ai-toolkit/internal-helper',
    'suggestion-part': 'patterns/ai-toolkit/suggestion-part',
  };
  const aliases = {
    swc: {
      'swc-response-status-step': { canonical: 'ResponseStatusStep', upstreamName: 'ResponseStatus' },
      'swc-suggestion-item': { canonical: 'SuggestionItem', upstreamName: 'SuggestionGroupSuggestionItem' },
    },
  };
  const data = {
    swc: {
      'swc-button': [],
      'swc-conversation-thread': [],
      'swc-message-sources': [],
      'swc-response-status-step': [],
      'swc-suggestion-item': [],
      'swc-internal-helper': [{ since: '2.0.0', status: 'internal' }],
      'swc-suggestion-part': [],
    },
  };
  const tags = excludeInternalSwc(
    swcComponentTags(components),
    (tag) => data.swc[tag],
  );
  const roster = filterRoster(joinRosters([], tags, [], aliases), ['SuggestionPart']);
  const { index } = buildIndex({
    roster,
    readData: (source, name) => data[source][name],
  });

  it('includes public pattern members with empty attributes while respecting exclusions', () => {
    assert.deepEqual(index.components.map(({ name, platforms }) => [name, platforms.web.swc]), [
      ['Button', { status: 'available' }],
      ['ConversationThread', { status: 'available' }],
      ['MessageSources', { status: 'available' }],
      ['ResponseStatusStep', { status: 'available', upstreamName: 'ResponseStatus' }],
      ['SuggestionItem', { status: 'available', upstreamName: 'SuggestionGroupSuggestionItem' }],
    ]);
  });

  it('carries pattern status and documentation aliases into component slices', () => {
    const slices = buildComponentSlices(index.components);
    assert.deepEqual(slices.map(({ slug, data: slice }) => [slug, slice.web.swc]), [
      ['button', { status: 'available' }],
      ['conversation-thread', { status: 'available' }],
      ['message-sources', { status: 'available' }],
      ['response-status-step', { status: 'available', upstreamName: 'ResponseStatus' }],
      ['suggestion-item', { status: 'available', upstreamName: 'SuggestionGroupSuggestionItem' }],
    ]);
  });

  it('builds pattern documentation metadata without changing ordinary component defaults', () => {
    const slices = buildComponentSlices(index.components);
    const names = buildImplComponentNames(slices, roster, {}, components);
    assert.deepEqual(names, {
      swc: {
        'conversation-thread': { docsSection: 'patterns-ai-toolkit' },
        'message-sources': { docsSection: 'patterns-ai-toolkit' },
        'response-status-step': { docs: 'ResponseStatus', docsSection: 'patterns-ai-toolkit' },
        'suggestion-item': { docs: 'SuggestionGroupSuggestionItem', docsSection: 'patterns-ai-toolkit' },
      },
    });
  });

  it('retains excluded child documentation without adding status rows or slices', () => {
    const catalog = joinRosters([], tags, [], aliases);
    const excluded = ['ResponseStatusStep', 'SuggestionItem', 'SuggestionPart'];
    const pageRoster = filterRoster(catalog, excluded);
    const { index: pageIndex } = buildIndex({
      roster: pageRoster,
      readData: (source, name) => data[source][name],
    });
    const slices = buildComponentSlices(pageIndex.components);
    const names = buildImplComponentNames(slices, catalog, {}, components);

    assert.deepEqual(names.swc['response-status-step'], {
      docs: 'ResponseStatus', docsSection: 'patterns-ai-toolkit',
    });
    assert.deepEqual(names.swc['suggestion-item'], {
      docs: 'SuggestionGroupSuggestionItem', docsSection: 'patterns-ai-toolkit',
    });
    assert.ok(pageIndex.components.every(({ name }) => !excluded.includes(name)));
    assert.ok(slices.every(({ slug }) => !['response-status-step', 'suggestion-item'].includes(slug)));
  });
});

describe('swcTagToPascal', () => {
  it('strips the swc- prefix and converts kebab to Pascal', () => {
    assert.equal(swcTagToPascal('swc-action-button'), 'ActionButton');
  });

  it('handles a single-word tag', () => {
    assert.equal(swcTagToPascal('swc-button'), 'Button');
  });

  it('is a no-op-ish for an already unprefixed word', () => {
    assert.equal(swcTagToPascal('swc-icon'), 'Icon');
  });
});

describe('canonicalNameForSwc', () => {
  it('uses the mechanical normalization by default', () => {
    assert.equal(canonicalNameForSwc('swc-action-button', {}), 'ActionButton');
  });

  it('lets an alias override the mechanical name', () => {
    const aliases = { 'swc-cta': 'CallToAction' };
    assert.equal(canonicalNameForSwc('swc-cta', aliases), 'CallToAction');
  });

  it('reads the canonical name off an object-shaped alias entry', () => {
    const aliases = { 'swc-cta': { canonical: 'CallToAction', upstreamName: 'swc-cta' } };
    assert.equal(canonicalNameForSwc('swc-cta', aliases), 'CallToAction');
  });
});

describe('normalizeName', () => {
  it('title-cases and strips separators and parentheses to a canonical key', () => {
    assert.equal(normalizeName('Bar panel and toolbar'), 'BarPanelAndToolbar');
    assert.equal(normalizeName('App frame (Browsing)'), 'AppFrameBrowsing');
  });
});

describe('canonicalNameForFigma', () => {
  it('normalizes a Figma display name by default', () => {
    assert.equal(canonicalNameForFigma('Action button', {}), 'ActionButton');
  });

  it('lets an alias merge a Figma name into an existing canonical row', () => {
    assert.equal(canonicalNameForFigma('Table', { Table: 'TableView' }), 'TableView');
  });

  it('lets an identity alias preserve a name normalizeName would otherwise mangle', () => {
    // Without the alias, `normalizeName` strips the parens to `CardsAsset`, splitting the
    // row from the RSP export that aliases to `Cards (Asset)`.
    assert.equal(canonicalNameForFigma('Cards (Asset)', {}), 'CardsAsset');
    assert.equal(
      canonicalNameForFigma('Cards (Asset)', { 'Cards (Asset)': 'Cards (Asset)' }),
      'Cards (Asset)',
    );
  });
});

describe('canonicalNameForRsp', () => {
  it('uses the RSP export name as-is by default', () => {
    assert.equal(canonicalNameForRsp('DatePicker', {}), 'DatePicker');
  });

  it('lets an alias merge a differently-named RSP export into an existing canonical row', () => {
    assert.equal(canonicalNameForRsp('ToastContainer', { ToastContainer: 'Toast' }), 'Toast');
  });

  it('reads the canonical name off an object-shaped alias entry', () => {
    const aliases = { ActionButtonGroup: { canonical: 'ActionGroup', upstreamName: 'ActionButtonGroup' } };
    assert.equal(canonicalNameForRsp('ActionButtonGroup', aliases), 'ActionGroup');
  });
});

describe('joinRosters', () => {
  it('joins RSP, SWC, and Figma entries that share a canonical name', () => {
    const roster = joinRosters(['ActionButton'], ['swc-action-button'], ['Action button'], {});
    assert.deepEqual(roster, [
      {
        name: 'ActionButton',
        sources: { rsp: 'ActionButton', swc: 'swc-action-button', figma: 'Action button' },
        upstreamNames: {},
      },
    ]);
  });

  it('keeps an RSP-only component as a single-source row', () => {
    const roster = joinRosters(['TableView'], [], [], {});
    assert.deepEqual(roster, [
      { name: 'TableView', sources: { rsp: 'TableView' }, upstreamNames: {} },
    ]);
  });

  it('keeps a SWC-only component as a single-source row', () => {
    const roster = joinRosters([], ['swc-color-loupe'], [], {});
    assert.deepEqual(roster, [
      { name: 'ColorLoupe', sources: { swc: 'swc-color-loupe' }, upstreamNames: {} },
    ]);
  });

  it('keeps a Figma-only design as a single-source row (union membership)', () => {
    const roster = joinRosters([], [], ['Bar panel and toolbar'], {});
    assert.deepEqual(roster, [
      { name: 'BarPanelAndToolbar', sources: { figma: 'Bar panel and toolbar' }, upstreamNames: {} },
    ]);
  });

  it('merges a Figma name into an existing row via the figma alias map', () => {
    const roster = joinRosters(['TableView'], [], ['Table'], { figma: { Table: 'TableView' } });
    assert.deepEqual(roster, [
      { name: 'TableView', sources: { rsp: 'TableView', figma: 'Table' }, upstreamNames: {} },
    ]);
  });

  it('redirects a mismatched SWC tag via the swc alias map', () => {
    const roster = joinRosters(['Asset'], ['swc-asset'], [], { swc: { 'swc-asset': 'AssetView' } });
    const names = roster.map((r) => r.name).sort();
    assert.deepEqual(names, ['Asset', 'AssetView']);
    assert.deepEqual(roster.find((r) => r.name === 'AssetView').sources, { swc: 'swc-asset' });
  });

  it('merges a differently-named RSP export into an existing row via the rsp alias map', () => {
    const roster = joinRosters(
      ['ToastContainer'],
      [],
      ['Toast'],
      { rsp: { ToastContainer: 'Toast' } },
    );
    assert.deepEqual(roster, [
      { name: 'Toast', sources: { rsp: 'ToastContainer', figma: 'Toast' }, upstreamNames: {} },
    ]);
  });

  it('returns rows sorted by canonical name', () => {
    const roster = joinRosters(['Zebra', 'Alpha'], ['swc-mango'], [], {});
    assert.deepEqual(roster.map((r) => r.name), ['Alpha', 'Mango', 'Zebra']);
  });

  it('joins a parenthesized Figma card with its differently-named RSP export via aliases', () => {
    const roster = joinRosters(
      ['AssetCard'],
      [],
      ['Cards (Asset)'],
      {
        rsp: { AssetCard: 'Cards (Asset)' },
        figma: { 'Cards (Asset)': 'Cards (Asset)' },
      },
    );
    assert.deepEqual(roster, [
      { name: 'Cards (Asset)', sources: { rsp: 'AssetCard', figma: 'Cards (Asset)' }, upstreamNames: {} },
    ]);
  });

  it('records a verified external name from an object-shaped rsp alias entry', () => {
    const roster = joinRosters(
      ['ActionButtonGroup'],
      [],
      [],
      { rsp: { ActionButtonGroup: { canonical: 'ActionGroup', upstreamName: 'ActionButtonGroup' } } },
    );
    assert.deepEqual(roster, [
      {
        name: 'ActionGroup',
        sources: { rsp: 'ActionButtonGroup' },
        upstreamNames: { rsp: 'ActionButtonGroup' },
      },
    ]);
  });

  it('does not set an external name for a plain-string alias entry (no verified direction)', () => {
    const roster = joinRosters(['ToastContainer'], [], [], { rsp: { ToastContainer: 'Toast' } });
    assert.deepEqual(roster[0].upstreamNames, {});
  });

  it('keeps the first-found external name across a many-to-one merge, regardless of order', () => {
    const aliases = {
      rsp: {
        CardPreview: 'Cards',
        Card: { canonical: 'Cards', upstreamName: 'Card' },
        CardView: 'Cards',
      },
    };
    const forward = joinRosters(['CardPreview', 'Card', 'CardView'], [], [], aliases);
    const reversed = joinRosters(['CardView', 'Card', 'CardPreview'], [], [], aliases);
    assert.equal(forward[0].upstreamNames.rsp, 'Card');
    assert.equal(reversed[0].upstreamNames.rsp, 'Card');
  });

  it('splits a card into duplicate rows when the Figma identity alias is missing', () => {
    // Regression guard: without the figma identity alias, `normalizeName` yields `CardsAsset`
    // while the RSP alias yields `Cards (Asset)`, so the two never merge.
    const roster = joinRosters(
      ['AssetCard'],
      [],
      ['Cards (Asset)'],
      { rsp: { AssetCard: 'Cards (Asset)' } },
    );
    const names = roster.map((r) => r.name);
    assert.equal(names.length, 2);
    assert.ok(names.includes('CardsAsset'), 'Figma name normalizes to CardsAsset');
    assert.ok(names.includes('Cards (Asset)'), 'RSP alias stays Cards (Asset)');
  });
});

describe('filterRoster', () => {
  const roster = [
    { name: 'AccordionItem', sources: { rsp: 'AccordionItem', swc: 'swc-accordion-item' } },
    { name: 'Button', sources: { rsp: 'Button', swc: 'swc-button' } },
    { name: 'Cell', sources: { rsp: 'Cell' } },
  ];

  it('drops excluded components from every implementation at once', () => {
    const result = filterRoster(roster, ['AccordionItem', 'Cell']);
    assert.deepEqual(result.map((r) => r.name), ['Button']);
  });

  it('is a no-op with an empty exclusion list', () => {
    assert.equal(filterRoster(roster, []).length, 3);
    assert.equal(filterRoster(roster).length, 3);
  });

  it('ignores exclusion names not present in the roster', () => {
    assert.equal(filterRoster(roster, ['Nonexistent']).length, 3);
  });
});

describe('swcComponentTags', () => {
  it('includes every discovered tag, including AI Toolkit pattern members', () => {
    const components = {
      button: 'components/button',
      tabs: 'components/tabs',
      'suggestion-group': 'patterns/ai-toolkit/suggestion',
      'response-status-step': 'patterns/ai-toolkit/response-status/response-status-step',
    };
    assert.deepEqual(swcComponentTags(components), [
      'swc-button', 'swc-tabs', 'swc-suggestion-group', 'swc-response-status-step',
    ]);
  });

  it('returns tags in components.json key order', () => {
    assert.deepEqual(
      swcComponentTags({ tabs: 'components/tabs', accordion: 'components/accordion' }),
      ['swc-tabs', 'swc-accordion'],
    );
  });
});

describe('excludeInternalSwc', () => {
  const dataByTag = {
    'swc-asset': [{ attribute: 'a', since: '2.0.0', status: 'internal' }],
    'swc-button': [{ attribute: 'b', since: '2.0.0' }],
    'swc-prompt-field': [{ attribute: 'c' }], // no since -> no maturity signal
  };
  const readData = (tag) => dataByTag[tag] ?? null;

  it('drops a tag whose extraction resolves to internal', () => {
    const tags = ['swc-asset', 'swc-button', 'swc-prompt-field'];
    assert.deepEqual(excludeInternalSwc(tags, readData), ['swc-button', 'swc-prompt-field']);
  });

  it('keeps a tag with no extraction data (floored later)', () => {
    assert.deepEqual(excludeInternalSwc(['swc-missing'], readData), ['swc-missing']);
  });
});

describe('toIndexStatus', () => {
  it('maps RSP stable data to Available with a Stable context', () => {
    assert.deepEqual(toIndexStatus('rsp', { props: [], status: 'stable' }), {
      status: 'available',
      context: 'Stable',
    });
  });

  it('maps RSP alpha data to Available with an Alpha context', () => {
    assert.deepEqual(toIndexStatus('rsp', { props: [], status: 'alpha' }), {
      status: 'available',
      context: 'Alpha',
    });
  });

  it('maps SWC internal-only data to Not available (internal is unmapped)', () => {
    // Internal components are excluded upstream (excludeInternalSwc), so the adapter no
    // longer maps `internal`; a stray value falls through to Not available.
    const data = [{ attribute: 'x', since: '2.0.0', status: 'internal' }];
    assert.deepEqual(toIndexStatus('swc', data), { status: 'not-available' });
  });

  it('maps SWC released public data to Available', () => {
    const data = [{ attribute: 'x', since: '2.0.0' }];
    assert.deepEqual(toIndexStatus('swc', data), { status: 'available', context: 'Stable' });
  });

  it('maps absent data to Not available', () => {
    assert.deepEqual(toIndexStatus('rsp', null), { status: 'not-available' });
    assert.deepEqual(toIndexStatus('swc', null), { status: 'not-available' });
  });
});

describe('buildIndex', () => {
  const columns = [
    { id: 'figma', label: 'Figma' },
    { id: 'rsp', label: 'React Spectrum' },
    { id: 'swc', label: 'Spectrum Web Components' },
  ];

  const roster = [
    { name: 'ActionButton', sources: { rsp: 'ActionButton', swc: 'swc-action-button', figma: 'Action button' } },
    { name: 'Modal', sources: { rsp: 'Modal' } },
    { name: 'PromptField', sources: { swc: 'swc-prompt-field' } },
    { name: 'TableView', sources: { rsp: 'TableView' } },
    { name: 'BarPanelAndToolbar', sources: { figma: 'Bar panel and toolbar' } },
  ];

  const dataById = {
    'rsp:ActionButton': { props: [], status: 'stable' },
    'swc:swc-action-button': [{ attribute: 'x', since: '2.0.0' }],
    // Present in the RSP roster but no doc page — the bridge yields null.
    'rsp:Modal': { props: [] },
    // Present in the SWC roster but no `since` — the bridge yields null.
    'swc:swc-prompt-field': [{ attribute: 'mode' }, { attribute: 'label' }],
    'rsp:TableView': { props: [], status: 'stable' },
    // Figma has no per-component data files; the reader always returns null for it.
  };
  const readData = (source, name) => dataById[`${source}:${name}`] ?? null;

  it('declares the columns (with labels) present for the platform', () => {
    const { index } = buildIndex({ roster, readData, columns });
    assert.deepEqual(index.implementations, { web: columns });
  });

  it('resolves each column from the roster + reader', () => {
    const { index } = buildIndex({ roster, readData, columns });
    const ab = index.components.find((c) => c.name === 'ActionButton');
    assert.deepEqual(ab.platforms.web.rsp, { status: 'available', context: 'Stable' });
    assert.deepEqual(ab.platforms.web.swc, { status: 'available', context: 'Stable' });
  });

  it('carries a roster entry\'s upstreamNames onto the matching cell as upstreamName', () => {
    const aliasedRoster = [
      { name: 'ActionGroup', sources: { rsp: 'ActionButtonGroup' }, upstreamNames: { rsp: 'ActionButtonGroup' } },
    ];
    const { index } = buildIndex({
      roster: aliasedRoster,
      readData: () => ({ props: [], status: 'stable' }),
      columns,
    });
    const ag = index.components.find((c) => c.name === 'ActionGroup');
    assert.equal(ag.platforms.web.rsp.upstreamName, 'ActionButtonGroup');
  });

  it('omits upstreamName when the roster entry has no upstreamNames entry for that column', () => {
    const { index } = buildIndex({ roster, readData, columns });
    const ab = index.components.find((c) => c.name === 'ActionButton');
    assert.ok(!Object.hasOwn(ab.platforms.web.rsp, 'upstreamName'));
  });

  it('emits Not available for a source a component lacks', () => {
    const { index } = buildIndex({ roster, readData, columns });
    const tv = index.components.find((c) => c.name === 'TableView');
    assert.deepEqual(tv.platforms.web.swc, { status: 'not-available' });
    assert.deepEqual(tv.platforms.web.figma, { status: 'not-available' });
  });

  it('floors a present Figma design to Available (no data files)', () => {
    const { index } = buildIndex({ roster, readData, columns });
    const bpt = index.components.find((c) => c.name === 'BarPanelAndToolbar');
    assert.deepEqual(bpt.platforms.web.figma, { status: 'available' });
    assert.deepEqual(bpt.platforms.web.rsp, { status: 'not-available' });
    assert.deepEqual(bpt.platforms.web.swc, { status: 'not-available' });
  });

  it('floors an SWC roster member with no maturity signal to Available', () => {
    const { index } = buildIndex({ roster, readData, columns });
    const pf = index.components.find((c) => c.name === 'PromptField');
    assert.deepEqual(pf.platforms.web.swc, { status: 'available' });
    assert.deepEqual(pf.platforms.web.rsp, { status: 'not-available' });
  });

  it('floors an RSP roster member with no doc page to Available (no context)', () => {
    const { index } = buildIndex({ roster, readData, columns });
    const modal = index.components.find((c) => c.name === 'Modal');
    assert.deepEqual(modal.platforms.web.rsp, { status: 'available' });
  });

  it('de-PascalCases RSP/SWC row labels and title-cases Figma-only row labels', () => {
    const { index } = buildIndex({ roster, readData, columns });
    assert.equal(index.components.find((c) => c.name === 'ActionButton').label, 'Action Button');
    assert.equal(index.components.find((c) => c.name === 'BarPanelAndToolbar').label, 'Bar Panel and Toolbar');
  });

  it('layers secondary guidance onto the matching cell', () => {
    const secondaries = { swc: { TableView: 'Use Gen1' } };
    const { index } = buildIndex({
      roster, readData, columns, secondaries,
    });
    const tv = index.components.find((c) => c.name === 'TableView');
    assert.equal(tv.platforms.web.swc.secondary, 'Use Gen1');
  });

  it('embeds a self-describing status legend for every status in the model', () => {
    const { index } = buildIndex({ roster, readData, columns });
    assert.deepEqual(Object.keys(index.statuses), Object.keys(STATUSES));
    assert.deepEqual(index.statuses.available, {
      label: STATUSES.available.label,
      definition: STATUSES.available.definition,
    });
  });

  it('omits the presentation-only color token from the legend', () => {
    assert.ok(!('color' in statusLegend().available));
  });
});

describe('readSecondaries', () => {
  const columns = [{ id: 'rsp' }, { id: 'swc' }, { id: 'figma' }];

  it('keys each overlay entry by canonical name, applying figma aliases', () => {
    const overlays = {
      rsp: [{ name: 'Alert Dialog', context: 'Use Dialog component' }],
      swc: [{ name: 'Table', context: 'Use Gen1' }],
      figma: null,
    };
    const secondaries = readSecondaries(columns, (id) => overlays[id], { figma: { Table: 'TableView' } });
    assert.equal(secondaries.rsp.AlertDialog, 'Use Dialog component');
    assert.equal(secondaries.swc.TableView, 'Use Gen1');
    assert.ok(!('figma' in secondaries));
  });
});

describe('applySecondaries', () => {
  const components = () => [
    { name: 'TableView', platforms: { web: { swc: { status: 'not-available' } } } },
  ];

  it('sets the secondary line on a matched cell', () => {
    const comps = components();
    applySecondaries(comps, { swc: { TableView: 'Use Gen1' } });
    assert.equal(comps[0].platforms.web.swc.secondary, 'Use Gen1');
  });

  it('warns when an overlay entry matches no component', () => {
    const warnings = applySecondaries(components(), { swc: { Nonexistent: 'x' } });
    assert.ok(warnings.some((w) => /unmatched/i.test(w) && /Nonexistent/.test(w)));
  });
});

describe('applyOverrides', () => {
  const base = () => [
    {
      name: 'ActionButton',
      platforms: { web: { rsp: { status: 'available', context: 'Stable' }, swc: { status: 'experimental' } } },
    },
  ];

  it('forces a status and carries note + context', () => {
    const overrides = {
      ActionButton: { web: { swc: { status: 'deprecated', note: 'superseded by Button' } } },
    };
    const { components } = applyOverrides(base(), overrides);
    assert.deepEqual(components[0].platforms.web.swc, {
      status: 'deprecated',
      note: 'superseded by Button',
    });
  });

  it('warns on a redundant override that matches the auto status', () => {
    const overrides = { ActionButton: { web: { swc: { status: 'experimental' } } } };
    const { warnings } = applyOverrides(base(), overrides);
    assert.ok(warnings.some((w) => /redundant/i.test(w) && /ActionButton/.test(w)));
  });

  it('does not call an explicit Figma identity selection a redundant status override', () => {
    const components = [{ name: 'MenuItem', platforms: { ios: { figma: { status: 'available' } } } }];
    const { warnings } = applyOverrides(components, {
      MenuItem: {
        ios: {
          figma: {
            status: 'available', figmaSource: 's2-ios', figmaNodeId: '5890:12360',
          },
        },
      },
    });
    assert.deepEqual(warnings, []);
  });

  it('warns on an override for an unknown component', () => {
    const overrides = { Nonexistent: { web: { rsp: { status: 'deprecated' } } } };
    const { warnings } = applyOverrides(base(), overrides);
    assert.ok(warnings.some((w) => /unknown component/i.test(w) && /Nonexistent/.test(w)));
  });

  it('warns on an override that targets an implementation the component lacks', () => {
    const overrides = { ActionButton: { web: { ios: { status: 'available' } } } };
    const { warnings } = applyOverrides(base(), overrides);
    assert.ok(warnings.some((w) => /ios/.test(w)));
  });

  it('warns on an override with an unknown status id', () => {
    const overrides = { ActionButton: { web: { rsp: { status: 'bogus' } } } };
    const { warnings } = applyOverrides(base(), overrides);
    assert.ok(warnings.some((w) => /bogus/.test(w)));
  });

  it('sets hasPage: false without changing the status', () => {
    const overrides = { ActionButton: { web: { rsp: { status: 'available', hasPage: false } } } };
    const { components } = applyOverrides(base(), overrides);
    assert.deepEqual(components[0].platforms.web.rsp, { status: 'available', hasPage: false });
  });

  it('does not warn as redundant when only hasPage changes', () => {
    const overrides = { ActionButton: { web: { rsp: { status: 'available', context: 'Stable', hasPage: false } } } };
    const { warnings } = applyOverrides(base(), overrides);
    assert.ok(!warnings.some((w) => /redundant/i.test(w)));
  });

  it('omits hasPage from the cell when true (the default)', () => {
    const overrides = { ActionButton: { web: { rsp: { status: 'deprecated', hasPage: true } } } };
    const { components } = applyOverrides(base(), overrides);
    assert.ok(!Object.hasOwn(components[0].platforms.web.rsp, 'hasPage'));
  });

  it('carries a page override onto the cell', () => {
    const overrides = {
      ActionButton: { web: { swc: { status: 'experimental', page: 'action-button-and-group' } } },
    };
    const { components } = applyOverrides(base(), overrides);
    assert.equal(components[0].platforms.web.swc.page, 'action-button-and-group');
  });

  it('does not warn as redundant when only page changes', () => {
    const overrides = {
      ActionButton: { web: { swc: { status: 'experimental', page: 'action-button-and-group' } } },
    };
    const { warnings } = applyOverrides(base(), overrides);
    assert.ok(!warnings.some((w) => /redundant/i.test(w)));
  });

  it('applies native naming metadata outside Figma without inventing code statuses', () => {
    const components = base();
    const figma = { status: 'available', figmaPageId: '1:2' };
    components[0].platforms.ios = { figma };
    const { warnings } = applyOverrides(components, {
      ActionButton: {
        ios: { page: 'action-buttons', upstreamName: 'Button' },
        android: { page: 'action-buttons', upstreamName: 'Button', package: 'buttons' },
      },
    });

    assert.deepEqual(warnings, []);
    assert.deepEqual(components[0].platforms.ios, {
      figma, page: 'action-buttons', upstreamName: 'Button',
    });
    assert.deepEqual(components[0].platforms.android, {
      page: 'action-buttons', upstreamName: 'Button', package: 'buttons',
    });
    assert.deepEqual(components[0].platforms.web, base()[0].platforms.web);
  });

  for (const [field, value] of [
    ['page', '../buttons'],
    ['upstreamName', '   '],
    ['package', 42],
  ]) {
    it(`rejects invalid native ${field} metadata`, () => {
      assert.throws(() => applyOverrides(base(), {
        ActionButton: { ios: { [field]: value } },
      }), /invalid.*ios.*ActionButton/i);
    });
  }
});

describe('buildComponentSlices', () => {
  it('keeps a native slice at the canonical slug when web shares a different page', () => {
    const web = { swc: { status: 'available', page: 'color-handle-and-loupe' } };
    const ios = {
      figma: {
        status: 'available', figmaSource: 's2-ios', figmaFile: 'OQExiy8bX0pRqee71eAWX6', figmaPageId: '1:2',
      },
    };
    const slices = buildComponentSlices([
      { name: 'ColorHandle', platforms: { web, ios } },
    ]);
    assert.deepEqual(slices, [
      { slug: 'color-handle-and-loupe', data: { web }, shared: true },
      { slug: 'color-handle', data: { ios }, shared: false },
    ]);
  });
  const components = [
    { name: 'ActionButton', platforms: { web: { swc: { status: 'available' } } } },
    { name: 'ActionGroup', platforms: { web: { swc: { status: 'available' } } } },
  ];

  it('slugs a normal component by its own name, not flagged shared', () => {
    const slices = buildComponentSlices(components);
    const actionButton = slices.find((s) => s.slug === 'action-button');
    assert.ok(actionButton);
    assert.equal(actionButton.shared, false);
  });

  it('redirects components carrying a page override to that shared slug, flagged shared', () => {
    const overridden = [
      { name: 'ActionButton', platforms: { web: { swc: { status: 'available', page: 'action-button-and-group' } } } },
      { name: 'ActionGroup', platforms: { web: { swc: { status: 'available', page: 'action-button-and-group' } } } },
    ];
    const slices = buildComponentSlices(overridden);
    assert.deepEqual(slices.map((s) => s.slug), ['action-button-and-group', 'action-button-and-group']);
    assert.ok(slices[0].shared);
    assert.ok(slices[1].shared);
  });

  it('carries a cell\'s own upstreamName through unchanged (buildIndex/applyOverrides set it, not this function)', () => {
    const withOriginalName = [
      { name: 'ActionButton', platforms: { web: { rsp: { status: 'available', upstreamName: 'ActionBtn' } } } },
    ];
    const slices = buildComponentSlices(withOriginalName);
    assert.equal(slices[0].data.web.rsp.upstreamName, 'ActionBtn');
  });

  it('carries the selected Figma reference from the index without a second lookup', () => {
    const rosterWithFigma = [{ name: 'ActionButton', sources: { figma: 'Action Button' } }];
    const { index } = buildIndex({
      roster: rosterWithFigma,
      readData: () => null,
      figmaRoster: [webDesign('Action Button', '1:1')],
    });
    const slices = buildComponentSlices(index.components);
    assert.equal(slices[0].data.web.figma.figmaPageId, '1:1');
    assert.equal(slices[0].data.web.figma.figmaSource, 's2-web');
    assert.equal(slices[0].data.figmaPageId, undefined);
  });

  it('prefers a `web.figma.figmaPageSource` override over the roster source name', () => {
    // Calendar has no Figma page of its own; a status-overrides.json entry redirects its
    // Design link to the Date and time field design without touching Calendar's own roster
    // membership (sources.figma is absent — this is a code-only component in Figma terms).
    const rosterNoFigmaSource = [{ name: 'Calendar', sources: { rsp: 'Calendar' } }];
    const { index } = buildIndex({
      roster: rosterNoFigmaSource,
      readData: () => null,
      overrides: {
        Calendar: {
          web: {
            figma: {
              status: 'available', figmaPageSource: 'Date and time field',
            },
          },
        },
      },
      figmaRoster: [webDesign('Date and time field', '10196:3411')],
    });
    const slices = buildComponentSlices(index.components);
    assert.equal(slices.find((slice) => slice.slug === 'calendar').data.web.figma.figmaPageId, '10196:3411');
  });

  it('preserves an explicitly selected Figma variant in the component slice', () => {
    const rosterCards = [{ name: 'Cards', sources: { figma: 'Cards (User)' } }];
    const { index } = buildIndex({
      roster: rosterCards,
      readData: () => null,
      aliases: { figma: { 'Cards (Asset)': 'Cards', 'Cards (User)': 'Cards' } },
      overrides: {
        Cards: {
          web: {
            figma: {
              status: 'available', figmaPageSource: 'Cards (Asset)',
            },
          },
        },
      },
      figmaRoster: [
        webDesign('Cards (Asset)', '10182:4354'),
        webDesign('Cards (User)', '10182:123493'),
      ],
    });
    const slices = buildComponentSlices(index.components);
    assert.equal(slices[0].data.web.figma.figmaPageId, '10182:4354');
  });

  it('rejects an unmatched page source during index resolution', () => {
    assert.throws(() => buildIndex({
      roster: [{ name: 'Calendar', sources: { rsp: 'Calendar' } }],
      readData: () => null,
      overrides: {
        Calendar: {
          web: {
            figma: {
              status: 'available', figmaPageSource: 'Date and Time Field',
            },
          },
        },
      },
      figmaRoster: [webDesign('Date and time field', '10196:3411')],
    }), /Unmatched Figma selection for web\/Calendar/);
  });
});

// Two fields per entry, because `docs` and `export` answer different questions and
// genuinely disagree: takeover-dialog documents at Dialog but renders FullscreenDialog.
// Collapsing them to one value shipped a bug before — see deps/docs/STATUS-FILES.md.
describe('buildImplComponentNames', () => {
  it('keeps resolved documentation overrides ahead of catalog aliases', () => {
    const slices = [{
      slug: 'response-status-step',
      data: { web: { swc: { upstreamName: 'CustomResponseStatus' } } },
    }];
    const catalog = [{
      name: 'ResponseStatusStep',
      sources: { swc: 'swc-response-status-step' },
      upstreamNames: { swc: 'ResponseStatus' },
    }];

    const names = buildImplComponentNames(slices, catalog);

    assert.equal(names.swc['response-status-step'].docs, 'CustomResponseStatus');
  });

  it('generates platform-specific page aliases and native documentation overrides', () => {
    const components = [
      { name: 'Toast', platforms: { ios: { page: 'snackbars-and-toasts' } } },
      {
        name: 'Snackbar',
        platforms: {
          android: {
            page: 'snackbars-and-toasts', upstreamName: 'SnackbarHost', package: 'snackbar',
          },
        },
      },
    ];

    assert.deepEqual(buildImplComponentNames([], [], {}, {}, components), {
      ios: { 'snackbars-and-toasts': { canonical: 'Toast' } },
      android: {
        snackbar: { docs: 'SnackbarHost', package: 'snackbar' },
        'snackbars-and-toasts': {
          canonical: 'Snackbar', docs: 'SnackbarHost', package: 'snackbar',
        },
      },
    });
  });

  it('keeps canonical native routes when a web component uses a shared page', () => {
    const components = [{
      name: 'ColorHandle',
      platforms: {
        web: { rsp: { status: 'available', page: 'color-handle-and-loupe' } },
        ios: { page: 'color-handles', upstreamName: 'ColorSlider' },
      },
    }];
    const slices = buildComponentSlices(components);

    assert.deepEqual(buildImplComponentNames(slices, [], {}, {}, components), {
      ios: {
        'color-handle': { docs: 'ColorSlider' },
        'color-handles': { canonical: 'ColorHandle', docs: 'ColorSlider' },
      },
    });
    assert.ok(slices.some(({ slug, data }) => slug === 'color-handle' && data.ios));
  });

  it('does not turn native Figma selections into documentation naming overrides', () => {
    const components = [{
      name: 'Button',
      platforms: { ios: { figma: { status: 'available', upstreamName: 'DesignOnlyName' } } },
    }];
    assert.deepEqual(buildImplComponentNames([], [], {}, {}, components), {});
  });

  for (const conflictingPage of ['native-controls', 'switch']) {
    it(`rejects a native page alias that conflicts with ${conflictingPage}`, () => {
      const components = [
        { name: 'Button', platforms: { ios: { page: conflictingPage } } },
        { name: 'Switch', platforms: { ios: { page: 'native-controls' } } },
      ];
      assert.throws(
        () => buildImplComponentNames([], [], {}, {}, components),
        /conflicting native page.*ios/i,
      );
    });
  }

  it('records the SWC pattern documentation section without replacing RSP package metadata', () => {
    const roster = [
      { name: 'ResponseStatus', sources: { swc: 'swc-response-status', rsp: 'ResponseStatus' } },
      { name: 'Button', sources: { swc: 'swc-button' } },
    ];
    assert.deepEqual(buildImplComponentNames([], roster, {
      ResponseStatus: { package: 'ai' },
    }, {
      'response-status': 'patterns/ai-toolkit/response-status',
      button: 'components/button',
    }), {
      rsp: { 'response-status': { package: 'ai' } },
      swc: { 'response-status': { docsSection: 'patterns-ai-toolkit' } },
    });
  });
  it('keys a docs name by impl and the slice\'s own slug', () => {
    const slices = [
      { slug: 'action-group', data: { web: { rsp: { status: 'available', upstreamName: 'ActionButtonGroup' } } } },
    ];
    assert.deepEqual(buildImplComponentNames(slices, []), {
      rsp: { 'action-group': { docs: 'ActionButtonGroup' } },
    });
  });

  it('picks up a page override\'s shared slug, since it reads the slice\'s slug directly', () => {
    const slices = [
      {
        slug: 'color-handle-and-loupe',
        data: {
          web: {
            rsp: { status: 'available', upstreamName: 'ColorHandle' },
            swc: { status: 'available', upstreamName: 'ColorHandle' },
          },
        },
      },
    ];
    assert.deepEqual(buildImplComponentNames(slices, []), {
      rsp: { 'color-handle-and-loupe': { docs: 'ColorHandle' } },
      swc: { 'color-handle-and-loupe': { docs: 'ColorHandle' } },
    });
  });

  it('omits a cell with no upstreamName', () => {
    const slices = [{ slug: 'action-button', data: { web: { rsp: { status: 'available' } } } }];
    assert.deepEqual(buildImplComponentNames(slices, []), {});
  });

  it('returns an empty object for no slices and no roster', () => {
    assert.deepEqual(buildImplComponentNames([], []), {});
  });

  it('excludes a figma cell\'s upstreamName — it redirects the Figma link, not a code implementation', () => {
    const slices = [{
      slug: 'calendar',
      data: {
        web: {
          figma: { status: 'available', figmaPageSource: 'Date and time field' },
          rsp: { status: 'available' },
        },
      },
    }];
    assert.deepEqual(buildImplComponentNames(slices, []), {});
  });

  it('records an export only where the RSP name differs from the slug-derived name', () => {
    const roster = [
      { name: 'Button', sources: { rsp: 'Button' } },
      { name: 'ActionGroup', sources: { rsp: 'ActionButtonGroup' } },
      { name: 'Table', sources: { rsp: 'TableView' } },
    ];
    assert.deepEqual(buildImplComponentNames([], roster), {
      rsp: {
        'action-group': { export: 'ActionButtonGroup' },
        table: { export: 'TableView' },
      },
    });
  });

  it('preserves acronym exports even when they match the canonical name', () => {
    const roster = [
      { name: 'AIButton', sources: { rsp: 'AIButton' } },
      { name: 'URLField', sources: { rsp: 'URLField' } },
      { name: 'HelpURL', sources: { rsp: 'HelpURL' } },
      { name: 'Button', sources: { rsp: 'Button' } },
    ];

    assert.deepEqual(buildImplComponentNames([], roster, {
      AIButton: { package: 'ai' },
    }), {
      rsp: {
        'ai-button': { export: 'AIButton', package: 'ai' },
        'url-field': { export: 'URLField' },
        'help-url': { export: 'HelpURL' },
      },
    });
  });

  it('records the package for a component that ships from a non-default RSP package', () => {
    // @react-spectrum/ai components are documented on one shared page, so the link builder
    // has to know which package a slug came from — the export name alone cannot say.
    const roster = [
      { name: 'UserMessage', sources: { rsp: 'UserMessage' } },
      { name: 'Button', sources: { rsp: 'Button' } },
    ];
    const rspComponents = {
      UserMessage: { interface: 'UserMessageProps', package: 'ai' },
      Button: { interface: 'ButtonProps' },
    };

    assert.deepEqual(buildImplComponentNames([], roster, rspComponents), {
      rsp: { 'user-message': { package: 'ai' } },
    });
  });

  it('records both export and package when the AI name also differs from the canonical one', () => {
    const roster = [{ name: 'SuggestionGroup', sources: { rsp: 'MessageSuggestionList' } }];
    const rspComponents = { MessageSuggestionList: { interface: 'MessageSuggestionListProps', package: 'ai' } };

    assert.deepEqual(buildImplComponentNames([], roster, rspComponents), {
      rsp: { 'suggestion-group': { export: 'MessageSuggestionList', package: 'ai' } },
    });
  });

  it('records no package when the roster map is not supplied', () => {
    const roster = [{ name: 'ActionGroup', sources: { rsp: 'ActionButtonGroup' } }];

    assert.deepEqual(buildImplComponentNames([], roster), {
      rsp: { 'action-group': { export: 'ActionButtonGroup' } },
    });
  });

  it('skips a component with no RSP source at all', () => {
    assert.deepEqual(buildImplComponentNames([], [{ name: 'FigmaOnly', sources: { figma: 'FigmaOnly' } }]), {});
  });

  // SWC renders by tag name, which deps/swc/components.json already maps, so it has no
  // separate export to record — only the shape is implementation-agnostic today.
  it('records no export for a SWC-only component', () => {
    assert.deepEqual(buildImplComponentNames([], [{ name: 'ActionButton', sources: { swc: 'action-button' } }]), {});
  });

  // The case the merge exists for: one slug, two different answers, both kept.
  it('carries docs and export side by side when they disagree', () => {
    const slices = [
      { slug: 'takeover-dialog', data: { web: { rsp: { status: 'available', upstreamName: 'Dialog' } } } },
    ];
    const roster = [{ name: 'TakeoverDialog', sources: { rsp: 'FullscreenDialog' } }];
    assert.deepEqual(buildImplComponentNames(slices, roster), {
      rsp: { 'takeover-dialog': { docs: 'Dialog', export: 'FullscreenDialog' } },
    });
  });
});
