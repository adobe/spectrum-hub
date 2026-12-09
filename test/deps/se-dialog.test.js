import { expect } from '@esm-bundle/chai';
import '../../deps/se/se.js';

describe('se-dialog controlled use', () => {
  let dialog;

  beforeEach(() => {
    dialog = document.createElement('se-dialog');
    dialog.setAttribute('manual', '');
    dialog.setAttribute('accessible-label', 'Spectrum AI');
    dialog.innerHTML = '<button type="button" autofocus>Close</button>';
    document.body.append(dialog);
  });

  afterEach(async () => {
    await new Promise((resolve) => { setTimeout(resolve, 40); });
    dialog.close();
    dialog.remove();
  });

  it('waits for explicit activation and mirrors open and closed state', async () => {
    await dialog.updateComplete;
    await new Promise((resolve) => { setTimeout(resolve, 40); });
    const nativeDialog = dialog.shadowRoot.querySelector('dialog');
    expect(nativeDialog.open).to.be.false;
    dialog.showModal();
    expect(nativeDialog.open).to.be.true;
    expect(dialog.open).to.be.true;
    dialog.close();
    expect(nativeDialog.open).to.be.false;
    expect(dialog.open).to.be.false;
    dialog.showModal();
    expect(nativeDialog.open).to.be.true;
  });

  it('forwards an accessible name to the native dialog', async () => {
    await dialog.updateComplete;
    expect(dialog.shadowRoot.querySelector('dialog').getAttribute('aria-label'))
      .to.equal('Spectrum AI');
  });

  it('preserves automatic opening for existing callers', async () => {
    dialog.removeAttribute('manual');
    dialog.remove();
    document.body.append(dialog);
    await dialog.updateComplete;
    await new Promise((resolve) => { setTimeout(resolve, 40); });
    expect(dialog.shadowRoot.querySelector('dialog').open).to.be.true;
  });
});
