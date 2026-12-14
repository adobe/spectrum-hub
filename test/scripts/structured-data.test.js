import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { getConfig, setConfig } from '../../scripts/ak.js';
import { clear } from '../../scripts/utils/data-store.js';
import addStructuredData from '../../scripts/utils/structured-data.js';

const selector = 'script[type="application/ld+json"]';
const pageSelector = '#site-structured-data';
const path = '/foundations/attention-hierarchy';
const origin = 'https://spectrum.adobe.com';
const timestamp = 1793995294;
const jsonResponse = (data) => new Response(JSON.stringify(data), {
  headers: { 'content-type': 'application/json' },
});
let sharedHead;

before(async () => {
  const response = await fetch('/head.html');
  expect(response.ok).to.be.true;
  sharedHead = new DOMParser().parseFromString(await response.text(), 'text/html');
});

describe('shared head configuration', () => {
  it('does not ship unconditional JSON-LD that would also appear on noindex pages', () => {
    expect(sharedHead.querySelectorAll(selector)).to.have.lengthOf(0);
  });
});

describe('structured data', () => {
  let sandbox;
  let fetchStub;
  let log;
  let originalUrl;
  let originalTitle;
  let originalConfig;
  let canonical;
  const fixtures = [];
  const readData = () => JSON.parse(document.head.querySelector(pageSelector).textContent);
  const readPage = readData;
  const addAuthoredData = (data) => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(data);
    document.head.append(script);
    fixtures.push(script);
    return script;
  };
  const addMeta = (name, content) => {
    const meta = document.createElement('meta');
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
    fixtures.push(meta);
    return meta;
  };

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    clear();
    originalUrl = window.location.href;
    originalTitle = document.title;
    originalConfig = getConfig();
    window.history.replaceState(null, '', `${path}?campaign=example#section`);
    document.title = 'Attention hierarchy';
    log = sandbox.spy();
    setConfig({ log });
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = `${origin}${path}`;
    document.head.append(canonical);
    fixtures.push(canonical);
    addMeta('description', '  Page-specific guidance.  ');
    fetchStub = sandbox.stub(window, 'fetch').callsFake(() => Promise.resolve(jsonResponse({
      data: [{ path, lastModified: timestamp }],
      offset: 0,
      limit: 1,
      total: 1,
    })));
  });

  afterEach(() => {
    sandbox.restore();
    clear();
    window.history.replaceState(null, '', originalUrl);
    document.title = originalTitle;
    setConfig(originalConfig);
    fixtures.splice(0).forEach((fixture) => fixture.remove());
    document.head.querySelectorAll(selector).forEach((script) => script.remove());
  });

  it('emits only page metadata with a reference to the DA-authored Organization', async () => {
    await addStructuredData();

    expect(readData()).to.deep.equal({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${origin}${path}`,
      url: `${origin}${path}`,
      name: 'Attention hierarchy',
      description: 'Page-specific guidance.',
      publisher: { '@id': `${origin}/#organization` },
      dateModified: '2026-11-06T20:01:34.000Z',
    });
    expect(document.head.querySelectorAll(selector)).to.have.lengthOf(1);
    expect(fetchStub.firstCall.args).to.deep.equal(['/query-index.json']);
  });

  it('publishes the base node before waiting for the date request', async () => {
    let settle;
    fetchStub.callsFake(() => new Promise((resolve) => { settle = resolve; }));
    const pending = addStructuredData();

    expect(readPage().name).to.equal('Attention hierarchy');
    expect(readPage()).not.to.have.property('dateModified');
    settle(jsonResponse({ data: [{ path, lastModified: timestamp }] }));
    await pending;
    expect(readPage().dateModified).to.equal('2026-11-06T20:01:34.000Z');
  });

  it('uses the canonical path on preview hosts rather than the browser route', async () => {
    canonical.href = `https://preview.spectrum.adobe.com${path}?tracking=x#heading`;
    window.history.replaceState(null, '', '/different-preview-route');
    await addStructuredData();

    expect(readPage().url).to.equal(`${origin}${path}`);
    expect(readPage().dateModified).to.equal('2026-11-06T20:01:34.000Z');
  });

  it('uses the browser pathname if canonical metadata is absent', async () => {
    canonical.remove();
    await addStructuredData();

    expect(readPage().url).to.equal(`${origin}${path}`);
  });

  it('gives different pages distinct identities', async () => {
    await addStructuredData();
    const firstId = readPage()['@id'];
    document.head.querySelector(pageSelector).remove();
    canonical.href = `${origin}/foundations/color`;
    await addStructuredData();

    expect(readPage()['@id']).to.equal(`${origin}/foundations/color`);
    expect(readPage()['@id']).not.to.equal(firstId);
  });

  ['https://[invalid', 'data:text/plain,example'].forEach((href) => {
    it(`logs an unusable canonical URL instead of publishing an invalid identity (${href})`, async () => {
      canonical.setAttribute('href', href);
      await addStructuredData();

      expect(document.head.querySelectorAll(pageSelector)).to.have.lengthOf(0);
      expect(log.calledOnce).to.be.true;
      expect(log.firstCall.args[0].message).to.include('canonical URL');
      expect(fetchStub.called).to.be.false;
    });
  });

  it('keeps the homepage node without inventing a date when it is not indexed', async () => {
    canonical.href = `${origin}/`;
    await addStructuredData();

    expect(readPage().url).to.equal(`${origin}/`);
    expect(readPage()).not.to.have.property('dateModified');
    expect(log.called).to.be.false;
  });

  [null, '   '].forEach((description) => {
    it(`omits ${description === null ? 'missing' : 'blank'} description metadata`, async () => {
      document.head.querySelector('meta[name="description"]').remove();
      if (description !== null) { addMeta('description', description); }
      await addStructuredData();

      expect(readPage()).not.to.have.property('description');
    });
  });

  it('preserves special characters as JSON data', async () => {
    const title = 'Spectrum "patterns" & </script><script>not executable</script>';
    document.title = title;
    await addStructuredData();

    expect(readPage().name).to.equal(title);
    expect(document.head.querySelectorAll(selector)).to.have.lengthOf(1);
  });

  [undefined, null, '', 'not-a-date', -1, 0, true, 1e15].forEach((lastModified) => {
    it(`omits an unavailable or invalid indexed date (${String(lastModified)})`, async () => {
      fetchStub.callsFake(() => Promise.resolve(jsonResponse({
        data: [{ path, lastModified }],
      })));
      await addStructuredData();

      expect(readPage()).not.to.have.property('dateModified');
    });
  });

  it('accepts a Unix-seconds timestamp serialized as a numeric string', async () => {
    fetchStub.callsFake(() => Promise.resolve(jsonResponse({
      data: [{ path, lastModified: String(timestamp) }],
    })));
    await addStructuredData();

    expect(readPage().dateModified).to.equal('2026-11-06T20:01:34.000Z');
  });

  it('follows index pagination to find the current page', async () => {
    fetchStub.onFirstCall().callsFake(() => Promise.resolve(jsonResponse({
      data: [{ path: '/another-page', lastModified: 1 }],
      offset: 0,
      limit: 1,
      total: 2,
    })));
    fetchStub.onSecondCall().callsFake(() => Promise.resolve(jsonResponse({
      data: [{ path, lastModified: timestamp }],
      offset: 1,
      limit: 1,
      total: 2,
    })));
    await addStructuredData();

    expect(fetchStub.secondCall.args).to.deep.equal(['/query-index.json?offset=1']);
    expect(readPage().dateModified).to.equal('2026-11-06T20:01:34.000Z');
  });

  it('does not duplicate nodes or index requests on repeated calls', async () => {
    await Promise.all([addStructuredData(), addStructuredData()]);
    await addStructuredData();

    expect(document.head.querySelectorAll(pageSelector)).to.have.lengthOf(1);
    expect(fetchStub.callCount).to.equal(1);
  });

  ['noindex, nofollow', 'NOINDEX, follow'].forEach((value) => {
    it(`skips all JSON-LD and index requests when robots contains ${value}`, async () => {
      const robots = addMeta('robots', value);
      await addStructuredData();

      expect(document.head.querySelectorAll(selector)).to.have.lengthOf(0);
      expect(fetchStub.called).to.be.false;
      expect(robots.content).to.equal(value);
    });
  });

  it('emits the page when robots explicitly allows indexing', async () => {
    addMeta('robots', 'index, follow');
    await addStructuredData();

    expect(document.head.querySelectorAll(selector)).to.have.lengthOf(1);
    expect(readPage()['@type']).to.equal('WebPage');
  });

  it('adds one WebPage alongside static DA Organization data without modifying it', async () => {
    const authored = addAuthoredData({
      '@context': 'https://schema.org',
      '@graph': [{
        '@type': 'Organization',
        '@id': `${origin}/#organization`,
        name: 'Spectrum',
        url: `${origin}/`,
        parentOrganization: {
          '@type': 'Organization',
          name: 'Adobe',
          url: 'https://www.adobe.com/',
        },
      }],
    });
    const original = authored.textContent;
    await Promise.all([addStructuredData(), addStructuredData()]);
    await addStructuredData();

    expect(document.head.querySelectorAll(selector)).to.have.lengthOf(2);
    expect(authored.textContent).to.equal(original);
    expect(readPage()['@type']).to.equal('WebPage');
    expect(readPage().publisher['@id']).to.equal(`${origin}/#organization`);
    expect(fetchStub.callCount).to.equal(1);
  });

  [
    { '@type': 'WebPage', name: 'Authored' },
    { '@graph': [{ '@type': 'WebPage', name: 'Authored' }] },
    [{ '@type': 'WebPage', name: 'Authored' }],
    { '@type': ['CreativeWork', 'WebPage'], name: 'Authored' },
  ].forEach((data, index) => {
    it(`preserves an authored WebPage without another script or index request (form ${index})`, async () => {
      const authored = addAuthoredData(data);
      const original = authored.textContent;
      await addStructuredData();

      expect(document.head.querySelectorAll(selector)).to.have.lengthOf(1);
      expect(authored.textContent).to.equal(original);
      expect(fetchStub.called).to.be.false;
    });
  });

  it('preserves unrelated JSON-LD while still adding page data', async () => {
    const authored = addAuthoredData({ '@type': 'BreadcrumbList', itemListElement: [] });
    const original = authored.textContent;
    await addStructuredData();

    expect(document.head.querySelectorAll(selector)).to.have.lengthOf(2);
    expect(authored.textContent).to.equal(original);
    expect(readPage()['@type']).to.equal('WebPage');
  });

  it('leaves static DA data untouched on noindex pages without requesting the index', async () => {
    const authored = addAuthoredData({ '@type': 'Organization', name: 'Spectrum' });
    const original = authored.textContent;
    addMeta('robots', 'noindex');
    await addStructuredData();

    expect(document.head.querySelectorAll(pageSelector)).to.have.lengthOf(0);
    expect(authored.textContent).to.equal(original);
    expect(fetchStub.called).to.be.false;
  });

  it('logs malformed authored JSON-LD and skips generation without modifying it', async () => {
    const authored = addAuthoredData({});
    authored.textContent = '{invalid json';
    await addStructuredData();

    expect(authored.textContent).to.equal('{invalid json');
    expect(document.head.querySelectorAll(selector)).to.have.lengthOf(1);
    expect(fetchStub.called).to.be.false;
    expect(log.calledOnce).to.be.true;
    expect(log.firstCall.args[0].message).to.include('authored JSON-LD');
  });

  ['network', 'http', 'json', 'shape'].forEach((failure) => {
    it(`logs an index ${failure} failure but preserves base page metadata`, async () => {
      if (failure === 'network') { fetchStub.rejects(new TypeError('network down')); }
      if (failure === 'http') {
        fetchStub.callsFake(() => Promise.resolve(new Response('', { status: 503 })));
      }
      if (failure === 'json') {
        fetchStub.callsFake(() => Promise.resolve(new Response('invalid json')));
      }
      if (failure === 'shape') {
        fetchStub.callsFake(() => Promise.resolve(jsonResponse({ unexpected: [] })));
      }
      await addStructuredData();

      expect(readPage().name).to.equal('Attention hierarchy');
      expect(readPage()).not.to.have.property('dateModified');
      expect(log.calledOnce).to.be.true;
      expect(log.firstCall.args[0]).to.be.instanceOf(Error);
      expect(log.firstCall.args[0].message).to.include('query index');
    });
  });
});
