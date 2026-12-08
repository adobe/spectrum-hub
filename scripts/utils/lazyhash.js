import { navigateToHeading } from './anchor-navigation.js';

(async function lazyHash() {
  const id = window.localStorage.getItem('lazyhash');
  if (!id) { return; }
  window.localStorage.removeItem('lazyhash');
  const target = document.getElementById(id);
  if (target?.matches('h1, h2, h3, h4, h5, h6')) {
    await navigateToHeading(target);
  } else {
    target?.scrollIntoView();
  }
}());
