/**
 * In page (isolated world, self-contained): show BudgetFork's notice at the top
 * of the store tab, or remove it when text is ''. A shadow root keeps the
 * store's styles and ours apart.
 */
export const showNotice = function showNotice(text) {
  const ID = 'budgetfork-basket-notice';
  const old = document.getElementById(ID);
  if (!text) {
    old?.remove();
    return true;
  }
  if (old?.dataset.text === text) return true; // also when the user closed it (hidden)
  old?.remove();
  const host = document.createElement('div');
  host.id = ID;
  host.dataset.text = text;
  host.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:calc(100vw - 24px)';
  const root = host.attachShadow({ mode: 'open' });
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.style.cssText =
    'display:flex;gap:14px;align-items:center;padding:12px 16px;border-radius:12px;background:#14210f;color:#f7f4e9;' +
    'border:2px solid #b9e34b;box-shadow:0 6px 24px rgba(0,0,0,.35);font:500 15px/1.4 system-ui,sans-serif';
  const msg = document.createElement('span');
  msg.textContent = `BudgetFork: ${text}`;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close');
  close.style.cssText = 'background:none;border:0;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:0';
  close.addEventListener('click', () => {
    host.style.display = 'none';
  });
  box.append(msg, close);
  root.append(box);
  (document.body ?? document.documentElement).append(host);
  return true;
};
