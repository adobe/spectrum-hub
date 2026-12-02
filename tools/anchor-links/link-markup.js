export default function createLinkMarkup(selected, baseUrl) {
  return selected.map(({ id, title }) => {
    const paragraph = document.createElement('p');
    const link = document.createElement('a');
    link.className = 'generated-anchor-link';
    link.href = `${baseUrl}#${id}`;
    link.title = title;
    link.append(document.createTextNode(title));

    paragraph.append(link);

    return paragraph.outerHTML;
  }).join('');
}
