export default function createLinkMarkup(selected) {
  return selected.map(({ id, title, headingTag }) => {
    const heading = document.createElement(headingTag);
    const link = document.createElement('a');
    link.className = 'generated-anchor-link';
    link.href = `#${id}`;
    link.title = title;
    link.append(document.createTextNode(title));

    heading.append(link);

    return heading.outerHTML;
  }).join('');
}
