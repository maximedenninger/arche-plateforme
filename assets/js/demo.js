/* =========================================================================
   ARCHE · mode présentation (ordinateur uniquement)
   Bouton « Lecture » en bas à droite : la page défile lentement toute seule,
   puis le site passe à une autre page au hasard, et ainsi de suite.
   Tout s'arrête dès que quelqu'un fait défiler, clique ou appuie sur une touche.
   ========================================================================= */
import { CAT, EVT } from './donnees.js';

const VITESSE = 38;          // pixels par seconde
const PAUSE_DEBUT = 2500;    // ms avant de commencer à défiler
const PAUSE_FIN = 4000;      // ms en bas de page avant de changer de page
const DUREE_FIXE = 20000;    // ms sur une page qui ne défile pas (maquette 3D)

let actif = false, raf = 0, minuteur = 0, cache = 0, bouton = null;
const large = () => matchMedia('(min-width:1000px) and (hover:hover)').matches;
const auHasard = t => t[Math.floor(Math.random() * t.length)];

function pages() {
  const L = CAT?.lieux || [], ex = L.filter(l => l.statut === 'explorable'), autres = L.filter(l => l.statut !== 'explorable');
  const evts = EVT?.evenements || [];
  return [
    () => '#/', () => '#/', () => '#/explorer', () => '#/carte', () => '#/evenements', () => '#/accueillir', () => '#/a-propos',
    () => ex.length && `#/lieu/${auHasard(ex).slug}`,
    () => ex.length && `#/lieu/${auHasard(ex).slug}/vue`,
    () => autres.length && `#/lieu/${auHasard(autres).slug}`,
    () => evts.length && `#/evenement/${auHasard(evts).slug}`,
  ];
}
function pageSuivante() {
  const ici = location.hash || '#/';
  let h = '', essais = 0;
  do { h = auHasard(pages())(); essais++; } while ((!h || h === ici) && essais < 30);
  location.hash = h || '#/';
}

function arreterDefilement() { cancelAnimationFrame(raf); clearTimeout(minuteur); raf = 0; }

/* appelé après l'affichage de chaque page */
export function demoPage() {
  arreterDefilement();
  if (!actif) return;
  minuteur = setTimeout(() => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max < 40) { minuteur = setTimeout(pageSuivante, DUREE_FIXE); return; }
    let y = scrollY, avant = performance.now();
    const pas = now => {
      if (!actif) return;
      y += VITESSE * Math.min(0.1, (now - avant) / 1000); avant = now;
      const fin = document.documentElement.scrollHeight - innerHeight;   // la page peut grandir (images chargées)
      window.scrollTo({ top: y, behavior: 'instant' });
      if (y >= fin - 1) { raf = 0; minuteur = setTimeout(pageSuivante, PAUSE_FIN); return; }
      raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
  }, PAUSE_DEBUT);
}

function regler(on) {
  actif = on;
  document.body.classList.toggle('demo-on', on);
  bouton?.setAttribute('aria-pressed', on);
  if (bouton) bouton.querySelector('span').textContent = on ? 'Pause' : 'Lecture auto';
  if (on) demoPage(); else { arreterDefilement(); document.body.classList.remove('curseur-cache'); }
}

export function initDemo() {
  bouton = document.createElement('button');
  bouton.className = 'demo-btn'; bouton.type = 'button'; bouton.setAttribute('aria-pressed', 'false');
  bouton.title = 'Faire défiler le site tout seul (pour une présentation)';
  bouton.innerHTML = `<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5l11 6.5-11 6.5z"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg><span>Lecture auto</span>`;
  bouton.addEventListener('click', e => { e.stopPropagation(); regler(!actif); });
  document.body.appendChild(bouton);
  // toute action de la personne reprend la main
  const stop = e => { if (actif && !bouton.contains(e.target)) regler(false); };
  addEventListener('wheel', stop, { passive: true });
  addEventListener('touchstart', stop, { passive: true });
  addEventListener('mousedown', stop);
  addEventListener('keydown', e => { if (actif) regler(false); });
  // le curseur disparaît pendant la lecture, et revient dès qu'on bouge la souris
  addEventListener('mousemove', () => {
    document.body.classList.remove('curseur-cache'); clearTimeout(cache);
    if (actif) cache = setTimeout(() => actif && document.body.classList.add('curseur-cache'), 2500);
  });
  matchMedia('(min-width:1000px) and (hover:hover)').addEventListener('change', () => { if (!large()) regler(false); });
}
