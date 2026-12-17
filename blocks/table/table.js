import { getConfig } from '../../scripts/ak.js';
import { getComponentProps } from '../../scripts/utils/extraction-status.js';

const config = getConfig();

const PROPS_TO_LABELS = {
  attribute: 'Attribute',
  property: 'Property',
  type: 'Type',
  default: 'Default value',
  description: 'Description',
  inheritedFrom: 'Inherited from',
  required: 'Required',
};

const PROP_ORDER = Object.keys(PROPS_TO_LABELS);

// Base interfaces whose props are DOM/ARIA/event plumbing rather than component API.
// The extractors write every resolved prop, since each consumer needs a different
// subset; filtering is this table's own choice. Button resolves 42 props, 8 of which
// are Spectrum's.
const EXCLUDED_SOURCES = new Set([
  'StyleProps',
  'DOMProps',
  'SlotProps',
  'GlobalDOMEvents',
  'GlobalDOMAttributes',
  'AriaLabelingProps',
  'AriaBaseButtonProps',
  'LinkDOMProps',
  'PressEvents',
  'FocusEvents',
  'KeyboardEvents',
  'HoverEvents',
  'FocusableDOMProps',
  'InputDOMProps',
  'TextInputDOMProps',
  'TextInputDOMEvents',
]);
// `kind`/`values`/`optional` back the playground's controls; this table shows the
// human-readable `type` instead.
const EXCLUDED_COLUMNS = new Set(['status', 'since', 'kind', 'values', 'optional']);
const TYPE_DISCLOSURE_THRESHOLD = 500;

/**
 * The column-header text repeated inside a body cell. Only the narrow stacked layout
 * shows it — there the `thead` is clipped out of view, so without this the values arrive
 * unlabeled. `aria-hidden` because the real `<th scope="col">` already names the cell for
 * assistive tech; a second copy would announce every header twice.
 */
const buildCellLabel = (text) => {
  const label = document.createElement('span');
  label.className = 'table-cell-label';
  label.setAttribute('aria-hidden', 'true');
  label.textContent = text;
  return label;
};

/** A body cell's value, wrapped so it stays one grid item beside its label. */
const buildCellValue = () => {
  const value = document.createElement('span');
  value.className = 'table-cell-value';
  return value;
};

const buildDescription = (text) => {
  const content = document.createDocumentFragment();
  const tokens = /(?<!`)(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)|(?<!!)\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/gi;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    const [markdown, backticks, codeText, label, href] = match;
    let node;
    if (backticks) {
      node = document.createElement('code');
      node.textContent = codeText;
    } else if (label.trim() && URL.canParse(href)) {
      node = document.createElement('a');
      node.href = href;
      node.append(buildDescription(label));
    }
    if (node) {
      content.append(text.slice(offset, match.index), node);
      offset = match.index + markdown.length;
    }
  }
  content.append(text.slice(offset));
  return content;
};

const buildTableElement = (headerCells, dataCells) => {
  const tableHead = document.createElement('thead');
  tableHead.classList.add('header-row');
  // explicitly resetting table roles so that when the CSS display property changes on
  // small screens, no accessibility issues arise (WCAG 1.3.1 (Info and Relationships))
  tableHead.role = 'rowgroup';

  const headRow = document.createElement('tr');
  headRow.classList.add('row');
  headRow.role = 'row';
  headerCells.forEach((cell) => { cell.role = 'columnheader'; });
  headRow.append(...headerCells);
  tableHead.append(headRow);

  const tableBody = document.createElement('tbody');
  tableBody.role = 'rowgroup';
  for (const cells of dataCells) {
    const bodyRow = document.createElement('tr');
    bodyRow.classList.add('row');
    bodyRow.role = 'row';
    cells.forEach((cell, i) => {
      cell.role = 'cell';
      const label = headerCells[i]?.textContent?.trim();
      if (label) { cell.prepend(buildCellLabel(label)); }
    });
    bodyRow.append(...cells);
    tableBody.append(bodyRow);
  }

  const table = document.createElement('table');
  table.role = 'table';
  table.append(tableHead, tableBody);
  return table;
};

// supports manually inputting tables in DA
const buildTable = (rows) => {
  const [headerRow, ...dataRows] = rows;

  const headerCells = [...headerRow.children].map((col) => {
    const columnHeader = document.createElement('th');
    columnHeader.scope = 'col';
    columnHeader.innerHTML = col.innerHTML;
    return columnHeader;
  });

  const dataCells = dataRows.map((row) => [...row.children].map((col) => {
    const tableCell = document.createElement('td');
    const value = buildCellValue();
    value.innerHTML = col.innerHTML;
    tableCell.append(value);
    return tableCell;
  }));

  return buildTableElement(headerCells, dataCells);
};

// supports populating data table with extracted JSON via a link
const buildDataTable = async (href) => {
  const resp = await fetch(href);
  if (!resp.ok) {
    config.log('Table data fetch failed:', href);
    return null;
  }
  const json = await resp.json();
  const rows = getComponentProps(json).filter(
    (prop) => !EXCLUDED_SOURCES.has(prop.inheritedFrom),
  );

  if (!rows?.length) { return null; }

  // gather all the available properties for dev table, in canonical column order
  const allKeys = [...new Set(rows.flatMap(Object.keys))]
    .filter((key) => !EXCLUDED_COLUMNS.has(key));
  const properties = [
    ...PROP_ORDER.filter((k) => allKeys.includes(k)),
    ...allKeys.filter((k) => !PROP_ORDER.includes(k)),
  ];

  const headerCells = properties.map((key) => {
    const columnHeaders = document.createElement('th');
    columnHeaders.scope = 'col';
    columnHeaders.textContent = PROPS_TO_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
    return columnHeaders;
  });

  // Create data rows
  const dataCells = rows.map((props) => properties.map((key) => {
    const tableCell = document.createElement('td');
    const value = buildCellValue();
    const resolvedValue = props[key] || '-';
    if (key === 'property'
      || key === 'attribute'
      || key === 'type'
      || (key === 'default' && resolvedValue !== '-')) {
      tableCell.classList.add('table-type-cell');
    }
    if (key === 'type' && typeof props[key] === 'string' && props[key].length > TYPE_DISCLOSURE_THRESHOLD) {
      const disclosure = document.createElement('se-disclosure');
      disclosure.setAttribute('preview', '');
      disclosure.setAttribute('label', `View more about ${props.attribute || props.property || 'this property'}`);
      disclosure.textContent = resolvedValue;
      value.append(disclosure);
    } else if (key === 'description' && typeof resolvedValue === 'string') {
      value.append(buildDescription(resolvedValue));
    } else {
      value.textContent = resolvedValue;
    }
    tableCell.append(value);
    return tableCell;
  }));

  return buildTableElement(headerCells, dataCells);
};

const buildScroller = (table, labelIds) => {
  const scroller = document.createElement('div');
  scroller.className = 'table-scroll';
  scroller.tabIndex = 0;
  if (labelIds.length) {
    scroller.role = 'region';
    scroller.setAttribute('aria-labelledby', labelIds.join(' '));
  }
  // WebKit does not natively scroll focused containers with horizontal arrows.
  scroller.addEventListener('keydown', (event) => {
    if (event.target !== scroller || event.defaultPrevented
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || !['ArrowLeft', 'ArrowRight'].includes(event.key)
      || scroller.scrollWidth - scroller.clientWidth <= 1) {
      return;
    }
    event.preventDefault();
    scroller.scrollBy({ left: event.key === 'ArrowLeft' ? -40 : 40 });
  });
  scroller.append(table);
  return scroller;
};

const watchScrollHint = (el, scroller, instructions) => {
  const update = () => {
    const overflow = scroller.scrollWidth - scroller.clientWidth;
    const remaining = overflow - Math.abs(scroller.scrollLeft);
    el.toggleAttribute('data-scroll-hint', remaining > 1);
    const descriptionId = overflow > 1 ? instructions.id : null;
    if (scroller.getAttribute('aria-describedby') !== descriptionId) {
      instructions.hidden = !descriptionId;
      if (descriptionId) {
        scroller.setAttribute('aria-describedby', descriptionId);
      } else {
        scroller.removeAttribute('aria-describedby');
      }
    }
  };
  update();
  // Measure again when styles, content, or the surrounding layout change.
  const observer = new ResizeObserver(update);
  observer.observe(scroller);
  observer.observe(scroller.querySelector('table'));
  scroller.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  document.fonts?.ready.then(update);
};

/**
 * A visually-hidden polite live region plus an `announce` fn that writes into it.
 *
 * WAI-ARIA APG live-region pattern via `role="status"` (WCAG 4.1.3 Status Messages):
 * `role="status"` carries an implicit `aria-live="polite"` + `aria-atomic="true"`
 */
const buildAnnouncer = () => {
  const region = document.createElement('div');
  region.className = 'visually-hidden';
  region.setAttribute('role', 'status');
  const announce = (message) => { region.textContent = message; };
  return { region, announce };
};

/**
 * A search control that filters the table down to rows by search term.
 */
const buildSearch = (table, announce) => {
  const wrap = document.createElement('div');
  wrap.className = 'table-search-wrap';

  const input = document.createElement('se-input');
  input.className = 'table-search';
  input.setAttribute('type', 'search');
  // Keep the label as the field's accessible name, but hide it visually — the search
  // icon and placeholder make the field self-evident.
  input.setAttribute('label', 'Search table');
  input.setAttribute('hide-label', '');
  input.setAttribute('placeholder', 'Search table…');

  const instructions = document.createElement('p');
  instructions.className = 'table-search-instructions visually-hidden';
  instructions.textContent = 'Type to filter table.';
  input.descriptionElement = instructions;

  let announcementTimeout;
  const filter = (query) => {
    let visible = 0;
    for (const row of table.querySelectorAll('tbody tr')) {
      const matches = [...row.querySelectorAll('.table-cell-value')]
        .some((cell) => cell.textContent.toLowerCase().includes(query));
      row.hidden = query !== '' && !matches;
      if (!row.hidden) { visible += 1; }
    }
    const count = `${visible} component${visible === 1 ? '' : 's'}`;
    const message = query ? `Table filtered to ${count}.` : `Table reset. ${count}.`;
    clearTimeout(announcementTimeout);
    announce('');
    announcementTimeout = setTimeout(() => announce(message), 300);
  };

  input.addEventListener('input', () => filter((input.value ?? '').trim().toLowerCase()));
  input.addEventListener('clear', () => filter(''));

  wrap.append(input, instructions);
  return wrap;
};

export default async function init(el) {
  const dataHref = el.querySelector('a[href$=".json"]')?.href;

  if (dataHref) {
    const table = await buildDataTable(dataHref);
    if (table) { el.replaceChildren(table); }
  } else {
    const table = buildTable([...el.children]);
    el.replaceChildren(table);
  }

  const table = el.querySelector('table');
  const h1 = document.querySelector('h1');

  // finds the heading that immediately precedes this table in the section, so each table
  // on the page gets its own accessible name rather than all sharing the first heading
  const section = el.closest('.section');
  const sectionHeading = [...(section?.querySelectorAll('h2, h3, h4, h5, h6') ?? [])]
    // eslint-disable-next-line no-bitwise
    .filter((h) => el.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING)
    .at(-1);
  const labelIds = [h1, sectionHeading].flatMap((heading) => {
    if (!heading) { return []; }
    if (!heading.id) { heading.id = `table-heading-${Math.random().toString(36).slice(2)}`; }
    return heading.id;
  });
  if (table && labelIds.length) { table.setAttribute('aria-labelledby', labelIds.join(' ')); }
  if (table) {
    const withSearch = el.classList.contains('with-search');
    if (withSearch || table.querySelector('se-disclosure')) {
      await import('../../deps/se/se.js');
    }
    const scroller = buildScroller(table, labelIds);
    const instructions = document.createElement('span');
    instructions.id = `table-scroll-instructions-${Math.random().toString(36).slice(2)}`;
    instructions.className = 'visually-hidden';
    instructions.textContent = 'Scrollable table. Use the left and right arrow keys to view more.';
    instructions.hidden = true;
    el.replaceChildren(scroller, instructions);
    if (withSearch) {
      const { region, announce } = buildAnnouncer();
      el.prepend(buildSearch(table, announce));
      el.append(region);
    }
    watchScrollHint(el, scroller, instructions);
  }
}
