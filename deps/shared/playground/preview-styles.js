export function attachPreviewStyles(hrefs, ownerDocument, reportError) {
  const links = [...new Set(hrefs)].map((href) => {
    const link = ownerDocument.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onerror = () => reportError('stylesheet-load', new Error(`Failed to load stylesheet ${link.href}`));
    return link;
  });
  ownerDocument.head.append(...links);
  return () => links.forEach((link) => {
    link.onerror = null;
    link.remove();
  });
}
