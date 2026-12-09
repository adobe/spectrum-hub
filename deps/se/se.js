import { LitElement, html, nothing } from 'lit';
import loadStyle from '../../scripts/utils/styles.js';

const styles = await Promise.all([
  loadStyle(import.meta.url),
  loadStyle(import.meta.url.replace('se.js', 'buttons.js')),
]);

/**
 * Reliably know when an interaction was keyboard or pointer based.
 */
let lastInput = 'keyboard';
window.addEventListener('pointerdown', () => (lastInput = 'pointer'), true);
window.addEventListener('keydown', () => (lastInput = 'keyboard'), true);

const getHash = () => Math.random().toString(36).slice(2, 7);

class SEFormElement extends LitElement {
  static formAssociated = true;

  static properties = {
    id: { type: String },
    type: { type: String },
    name: { type: String },
    value: { type: String },
    class: { type: String },
    label: { type: String },
    error: { type: String },
    placeholder: { type: String },
    disabled: { type: Boolean },
    _idHash: { state: true },
    labelPosition: { type: String },
  };

  constructor() {
    super();
    this._internals = this.attachInternals();
    this._idHash = this.id ? `${this.id}-${getHash()}` : getHash();
  }

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.adoptedStyleSheets = styles;
    this._internals.setFormValue(this.value);
  }

  handleFocusIn() {
    if (this._programmaticFocus) return;
    if (lastInput === 'keyboard') this._internals.states.add('keyboard-focus');
  }

  handleFocusOut() {
    this._internals.states.delete('keyboard-focus');
  }

  get form() {
    return this._internals.form;
  }
}

class SEInput extends SEFormElement {
  // role/aria-label/aria-expanded/aria-autocomplete/autocomplete forward
  // straight onto the real <input>. aria-controls/aria-activedescendant
  // can't: their targets
  // live in the caller's shadow root, one level up, and id strings don't
  // cross that boundary. Cross-root ARIA Reflection (ariaControlsElements/
  // ariaActiveDescendantElement) takes live Element references instead, so
  // callers pass those via the controlsElement/activeDescendantElement props.
  static properties = {
    role: { type: String },
    autocomplete: { type: String },
    'aria-label': { type: String },
    'aria-expanded': { type: String },
    'aria-autocomplete': { type: String },
    controlsElement: { attribute: false },
    descriptionElement: { attribute: false },
    activeDescendantElement: { attribute: false },
  };

  setActiveDescendantElement(element) {
    this.activeDescendantElement = element;
    if (this.input) {
      this.input.ariaActiveDescendantElement = element;
    }
  }

  async focus() {
    this._programmaticFocus = true;
    await this.updateComplete;
    this.shadowRoot.querySelector('input')?.focus();
    this._programmaticFocus = false;
  }

  handleEvent(event) {
    this.value = event.target.value;
    this._internals.setFormValue(this.value);
    if (event instanceof Event) {
      const wcEvent = new event.constructor(event.type, event);
      this.dispatchEvent(wcEvent);
    }
  }

  handleClear() {
    // clear out the value
    this.input.value = '';
    // propegate the change
    const event = { target: this.input };
    this.handleEvent(event);
    // bubble out the WC
    const opts = { detail: event, bubbles: true, composed: true };
    const clearEvent = new CustomEvent('clear', opts);
    this.dispatchEvent(clearEvent);
  }

  handleKeyDown(event) {
    if (event.key !== 'Enter') return;

    // The owning combobox handles Enter when one of its options is active.
    if (this.activeDescendantElement) return;

    if (!this.form) return;

    const submitEvent = new SubmitEvent('submit', { bubbles: false, cancelable: true });

    this.form.dispatchEvent(submitEvent);

    // Do nothing if the event was prevented
    if (submitEvent.defaultPrevented) return;

    // Submit the form if not prevented
    this.form.submit();
  }

  get input() {
    return this.shadowRoot.querySelector('input');
  }

  renderSearchIcon() {
    return html`
      <svg class="icon icon-search" viewBox="0 0 20 20" aria-hidden="true">
        <use href="/img/icons/s2-icon-search-20-n.svg#icon"></use>
      </svg>`;
  }

  renderSearchClear() {
    return html`
      <button @click=${this.handleClear} aria-label="Clear search">
        <svg class="icon icon-close" viewBox="0 0 10 10" aria-hidden="true">
          <use href="/img/icons/s2-icon-close-10-n.svg#icon"></use>
        </svg>
      </button>`;
  }

  render() {
    return html`
      <div class="se-inputfield ${this.labelPosition === 'side' ? 'side-label' : ''}">
        ${this.label ? html`<label for="${this._idHash}">${this.label}</label>` : nothing}
        <div class="se-input-wrapper">
          ${this.type === 'search' ? this.renderSearchIcon() : nothing}
          <input
            type=${this.type}
            role=${this.role || nothing}
            autocomplete=${this.autocomplete || nothing}
            aria-label=${this['aria-label'] || nothing}
            aria-expanded=${this['aria-expanded'] || nothing}
            aria-autocomplete=${this['aria-autocomplete'] || nothing}
            .ariaControlsElements=${this.controlsElement ? [this.controlsElement] : []}
            .ariaDescribedByElements=${this.descriptionElement ? [this.descriptionElement] : []}
            .ariaActiveDescendantElement=${this.activeDescendantElement ?? null}
            name=${this.name}
            id=${this._idHash}
            placeholder=${this.placeholder || nothing}
            .value="${this.value || ''}"
            @input=${this.handleEvent}
            @change=${this.handleEvent}
            @keydown=${this.handleKeyDown}
            @focusin=${this.handleFocusIn}
            @focusout=${this.handleFocusOut}
            class="${this.class} ${this.error ? 'has-error' : ''}" />
          ${this.type === 'search' ? this.renderSearchClear() : nothing}
        </div>
        ${this.error ? html`<p class="se-inputfield-error-text">${this.error}</p>` : nothing}
      </div>
    `;
  }
}

class SETextarea extends SEFormElement {
  static properties = {
    rows: { type: String },
    cols: { type: String },
  }

  handleEvent(event) {
    this.value = event.target.value;
    this._internals.setFormValue(this.value);
    const wcEvent = new event.constructor(event.type, event);
    this.dispatchEvent(wcEvent);
  }

  render() {
    return html`
      <div class="se-inputfield se-inputarea ${this.labelPosition === 'side' ? 'side-label' : ''}">
        ${this.label ? html`<label for="${this._idHash}">${this.label}</label>` : nothing}
        <textarea
          name=${this.name}
          id=${this._idHash}
          .value="${this.value || ''}"
          rows=${this.rows || nothing}
          cols=${this.cols || nothing}
          placeholder=${this.placeholder || nothing}
          @input=${this.handleEvent}
          @change=${this.handleEvent}
          @focusin=${this.handleFocusIn}
          @focusout=${this.handleFocusOut}
          class="${this.class} ${this.error ? 'has-error' : ''} ${this.label ? 'has-label' : ''}"></textarea>
        ${this.error ? html`<p class="se-inputfield-error-text">${this.error}</p>` : nothing}
      </div>
    `;
  }
}

class SECheckbox extends LitElement {
  static formAssociated = true;

  static properties = {
    name: { type: String },
    checked: { type: Boolean },
    error: { type: String },
  };

  constructor() {
    super();
    this._internals = this.attachInternals();
  }

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.adoptedStyleSheets = styles;
    this._updateFormValue();
  }

  get type() {
    return 'checkbox';
  }

  get value() {
    return this.checked ? 'true' : '';
  }

  _updateFormValue() {
    if (this.checked) {
      this._internals.setFormValue('true');
    } else {
      this._internals.setFormValue('');
    }
  }

  handleChange(event) {
    this.checked = event.target.checked;
    this._updateFormValue();
    const wcEvent = new event.constructor(event.type, { bubbles: true, composed: true });
    this.dispatchEvent(wcEvent);
  }

  render() {
    return html`
      <div class="se-checkbox">
        <input
          type="checkbox"
          id="${this.name}"
          name="${this.name}"
          ?checked=${this.checked}
          class="${this.error ? 'has-error' : ''}"
          @change=${this.handleChange}
        />
        <label for="${this.name}"><slot></slot></label>
        ${this.error ? html`<p class="se-inputfield-error-text">${this.error}</p>` : nothing}
      </div>
    `;
  }
}

class SESwitch extends SECheckbox {
  static properties = {
    labelPosition: { type: String },
  };

  render() {
    return html`
      <div class="se-switch ${this.labelPosition === 'side' ? 'side-label' : ''}">
        <input
          type="checkbox"
          role="switch"
          id="${this.name}"
          name="${this.name}"
          ?checked=${this.checked}
          class="${this.error ? 'has-error' : ''}"
          @change=${this.handleChange}
        />
        <label for="${this.name}">
          <span class="se-switch-track"><span class="se-switch-thumb"></span></span>
          <span class="se-switch-label-text"><slot></slot></span>
        </label>
        ${this.error ? html`<p class="se-inputfield-error-text">${this.error}</p>` : nothing}
      </div>
    `;
  }
}

class SESelect extends SEFormElement {
  update(props) {
    if (props.has('value')) {
      this._internals.setFormValue(this.value);
      if (this._select) this._select.value = this.value;
    }
    super.update();
  }

  handleChange(event) {
    this.value = event.target.value;
    this._internals.setFormValue(this.value);
    const wcEvent = new event.constructor(event.type, event);
    this.dispatchEvent(wcEvent);
  }

  firstUpdated() {
    // Adopt light DOM options into the shadow select
    this._select.append(...this.childNodes);

    // Set the initial value to the first option
    if (!this.value && this._select.options.length) {
      this.value = this._select.options[0].value;
    }

    // Always ensure the internal select has the current value
    this._select.value = this.value;
  }

  get _select() {
    return this.shadowRoot.querySelector('select');
  }

  render() {
    return html`
      <div class="se-inputfield ${this.labelPosition === 'side' ? 'side-label' : ''}">
        ${this.label ? html`<label for="${this._idHash}">${this.label}</label>` : nothing}
        <div class="se-inputfield-select-wrapper">
          <select
            id=${this._idHash}
            name=${this.name}
            value=${this.value}
            @focusin=${this.handleFocusIn}
            @focusout=${this.handleFocusOut}
            @change=${this.handleChange}
            ?disabled=${this.disabled}
            class="${this.error ? 'has-error' : ''}">
          </select>
          <svg viewBox="0 0 20 20" aria-hidden="true"><use href="/img/icons/s2-icon-chevrondown-20-n.svg#icon"></use></svg>
        </div>
        ${this.error ? html`<p class="se-inputfield-error-text">${this.error}</p>` : nothing}
      </div>
    `;
  }
}

class SEButton extends LitElement {
  static formAssociated = true;

  static properties = {
    class: { type: String },
    disabled: { type: Boolean },
    type: { type: String },
  };

  constructor() {
    super();
    this._internals = this.attachInternals();
    this.type = 'button';
  }

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.adoptedStyleSheets = styles;
  }

  get _attrs() {
    return this.getAttributeNames().reduce((acc, name) => {
      if ((name === 'class' || name === 'label' || name === 'disabled' || name === 'type')) return acc;
      acc[name] = this.getAttribute(name);
      return acc;
    }, {});
  }

  handleClick() {
    if (this.disabled) return;
    const { form } = this._internals;
    if (!form) return;
    if (this.type === 'submit') form.requestSubmit();
    else if (this.type === 'reset') form.reset();
  }

  render() {
    return html`
      <span class="se-button" part="wrap">
        <button
          part="base"
          type="button"
          class="${this.class}"
          ?disabled=${this.disabled}
          @click=${this.handleClick}>
          <slot></slot>
        </button>
      </span>`;
  }
}

class SESegmentedControl extends LitElement {
  static properties = {
    label: { type: String },
    labelPosition: { type: String },
    _idHash: { state: true },
  };

  constructor() {
    super();
    this._idHash = getHash();
  }

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.adoptedStyleSheets = styles;
  }

  handleChange() {
    this._segmentWrapper.querySelectorAll('input[type="radio"]').forEach((radio) => {
      radio.toggleAttribute('checked', radio.checked);
    });
  }

  firstUpdated() {
    // Adopt light DOM options into the shadow
    this._segmentWrapper.prepend(...this.childNodes);
    this._segmentWrapper.addEventListener('change', () => this.handleChange());
    this._linkLabelToGroup();
  }

  // The group's accessible name normally comes from a slotted <fieldset><legend>.
  // When the caller instead uses our own `label` (e.g. for side-label layout),
  // wire it up via aria-labelledby so the group still has a name — but only if
  // the caller didn't already supply their own legend.
  _linkLabelToGroup() {
    if (!this.label) return;
    const fieldset = this._segmentWrapper.querySelector('fieldset');
    if (!fieldset || fieldset.querySelector('legend')) return;
    const labelEl = this.shadowRoot.querySelector('.se-segmentedcontrol-field > label');
    if (!labelEl) return;
    labelEl.id = `se-segmentedcontrol-label-${this._idHash}`;
    fieldset.setAttribute('aria-labelledby', labelEl.id);
  }

  get _segmentWrapper() {
    return this.shadowRoot.querySelector('.se-segmentedcontrol');
  }

  render() {
    return html`
      <div class="se-segmentedcontrol-field ${this.labelPosition === 'side' ? 'side-label' : ''}">
        ${this.label ? html`<label>${this.label}</label>` : nothing}
        <div class="se-segmentedcontrol">
          <div class="indicator"></div>
        </div>
      </div>
      <slot></slot>
    `;
  }
}

class SEDisclosure extends LitElement {
  static properties = {
    label: { type: String },
    expanded: { type: Boolean, reflect: true },
    preview: { type: Boolean },
    _previewText: { state: true },
    _overflows: { state: true },
  };

  constructor() {
    super();
    this.label = 'Details';
    this.expanded = false;
    this.preview = false;
    this._previewText = '';
    this._overflows = false;
    this._measure = this._measure.bind(this);
    this._syncContent = this._syncContent.bind(this);
    this._resizeObserver = new ResizeObserver(this._measure);
    this._contentObserver = new MutationObserver(this._syncContent);
  }

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.adoptedStyleSheets = styles;
    this._resizeObserver.observe(this);
    this._contentObserver.observe(this, { childList: true, characterData: true, subtree: true });
    document.fonts.addEventListener('loadingdone', this._measure);
    this._syncContent();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._resizeObserver.disconnect();
    this._contentObserver.disconnect();
    document.fonts.removeEventListener('loadingdone', this._measure);
  }

  _syncContent() {
    this._previewText = this.textContent;
  }

  updated() {
    this._measure();
  }

  _measure() {
    if (!this.preview || !this.isConnected) return;
    const preview = this.shadowRoot.querySelector('.se-disclosure-preview');
    if (!preview?.clientWidth) return;
    this._overflows = preview.scrollHeight > preview.clientHeight + 1;
  }

  _toggle() {
    this.expanded = !this.expanded;
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }

  _handlePanelKeyDown(event) {
    const panel = event.currentTarget;
    // WebKit does not natively scroll the focused panel with vertical arrows.
    if (event.target !== panel || event.defaultPrevented
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || !['ArrowUp', 'ArrowDown'].includes(event.key)
      || panel.scrollHeight - panel.clientHeight <= 1) {
      return;
    }
    event.preventDefault();
    panel.scrollBy({ top: event.key === 'ArrowUp' ? -40 : 40 });
  }

  render() {
    const collapsible = !this.preview || this._overflows;
    const open = !collapsible || this.expanded;
    return html`
      <div class="se-disclosure">
        ${collapsible ? html`
          <button type="button" id="trigger" aria-expanded=${String(this.expanded)}
            aria-controls="panel" @click=${this._toggle}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3 5 5-5 5"></path>
            </svg>
            <span class="se-disclosure-label">${this.label}</span>
          </button>` : nothing}
        ${this.preview ? html`
          <div class="se-disclosure-preview ${open ? 'measuring' : ''}"
            aria-hidden="true">${this._previewText}</div>` : nothing}
        <div id="panel" class="se-disclosure-panel" ?hidden=${!open}
          role=${collapsible ? 'region' : nothing}
          aria-labelledby=${collapsible ? 'trigger' : nothing}
          @keydown=${this._handlePanelKeyDown}
          tabindex=${collapsible ? '0' : nothing}><slot></slot></div>
      </div>`;
  }
}

class SEDialog extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
    manual: { type: Boolean },
    accessibleLabel: { type: String, attribute: 'accessible-label' },
    overflow: { type: String },
    heading: { type: String },
    closedby: { type: String },
    _showLazyModal: { state: true },
  };

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.adoptedStyleSheets = styles;
    // Automatically show if added to the dom
    if (!this.manual) {
      setTimeout(() => { this.showModal(); }, 20);
    }
  }

  updated() {
    if (this._showLazyModal && this._dialog) {
      this._showLazyModal = undefined;
      this.showModal();
    }
  }

  showModal() {
    // If the shadowDom has not been fully rendered,
    // mark it as lazy for updated to handle.
    if (!this._dialog) {
      this._showLazyModal = true;
      return;
    }
    this._dialog.showModal();
    this.open = true;
    this.findCloseButtons();
  }

  findCloseButtons() {
    const closeBtns = this.querySelectorAll('[commandfor]');
    if (!closeBtns.length) return;

    const closeHandler = this.close.bind(this);
    closeBtns.forEach((btn) => {
      btn.addEventListener('click', closeHandler);
    });
  }

  show() {
    this._dialog.show();
    this.open = true;
  }

  close() {
    this._dialog.close();
    this.open = false;
  }

  onClose(e) {
    this.open = this._dialog.open;
    this.dispatchEvent(new Event('close', e));
  }

  get _dialog() {
    return this.shadowRoot.querySelector('dialog');
  }

  render() {
    return html`
      <dialog
        part="dialog"
        aria-label=${this.accessibleLabel || nothing}
        closedby=${this.closedby || nothing}
        class="se-dialog ${this.overflow ? `overflow-${this.overflow}` : ''}"
        @close=${this.onClose}>
        <div class="se-dialog-inner" part="content">
          ${this.heading ? html`<p class="heading-size-m">${this.heading}</p>` : nothing}
          <slot></slot>
        </div>
      </dialog>`;
  }
}

customElements.define('se-input', SEInput);
customElements.define('se-textarea', SETextarea);
customElements.define('se-checkbox', SECheckbox);
customElements.define('se-switch', SESwitch);
customElements.define('se-select', SESelect);
customElements.define('se-button', SEButton);
customElements.define('se-segmentedcontrol', SESegmentedControl);
customElements.define('se-dialog', SEDialog);
customElements.define('se-disclosure', SEDisclosure);

document.body.classList.add('se-loaded');
