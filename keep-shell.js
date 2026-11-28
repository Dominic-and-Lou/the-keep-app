const rooms = [...document.querySelectorAll('[data-room]')];
const roomButtons = [...document.querySelectorAll('[data-room-target]')];
const menuButton = document.querySelector('.menu-toggle');
const roomNav = document.querySelector('.room-nav');

function showRoom(roomName, updateHash = true) {
  const nextRoom = rooms.some((room) => room.dataset.room === roomName) ? roomName : 'hearth';

  rooms.forEach((room) => {
    const active = room.dataset.room === nextRoom;
    room.classList.toggle('is-active', active);
    room.hidden = !active;
  });

  roomButtons.forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.roomTarget === nextRoom));
  });

  if (updateHash && window.location.hash !== `#${nextRoom}`) {
    history.pushState(null, '', `#${nextRoom}`);
  }

  menuButton?.setAttribute('aria-expanded', 'false');
  roomNav?.classList.remove('is-open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

roomButtons.forEach((button) => {
  button.addEventListener('click', () => showRoom(button.dataset.roomTarget));
});

menuButton?.addEventListener('click', () => {
  const open = roomNav.classList.toggle('is-open');
  menuButton.setAttribute('aria-expanded', String(open));
});

window.addEventListener('hashchange', () => showRoom(window.location.hash.slice(1), false));

function updateClock() {
  const now = new Date();
  document.querySelector('#keep-time').textContent = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
  document.querySelector('#keep-date').textContent = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
}

updateClock();
setInterval(updateClock, 30_000);
showRoom(window.location.hash.slice(1) || 'hearth', false);

if ('serviceWorker' in navigator && (window.isSecureContext || window.location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((error) => {
      console.warn('The Keep could not prepare its offline doorway.', error);
    });
  });
}
