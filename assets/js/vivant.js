/* =========================================================================
   ARCHE · maquette vivante (vue 3D uniquement)
   - le feuillage bouge dans le vent (matériaux « Feuillage… » et « Buisson »)
   - des petits vols d'oiseaux tournent au-dessus du site
   Rien à préparer dans Blender : tout se règle ici, au chargement du modèle.
   Les mouvements sont coupés si la personne a demandé « réduire les animations ».
   ========================================================================= */

const FEUILLAGE = /^(feuillage|buisson)/i;   // noms des matériaux qui bougent au vent
const VENT = 0.3;          // amplitude du vent, en mètres (échelle réelle du modèle)
const VOLEES = 2;           // nombre de groupes d'oiseaux
const OISEAUX = 5;          // oiseaux par groupe
const ENVERGURE = 3;        // en mètres réels, volontairement grossie pour être visible sur la maquette

export function animerMaquette(mv) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sym = Object.getOwnPropertySymbols(mv).find(s => s.description === 'scene');
  const scene = sym && mv[sym];
  if (!scene) return;

  // 1. le vent : on ajoute un petit balancement au shader des matériaux de feuillage
  const temps = { value: 0 };
  const deja = new Set();
  let feuille = null;
  scene.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || !FEUILLAGE.test(m.name || '')) continue;
      feuille = feuille || o;
      if (deja.has(m)) continue;
      deja.add(m);
      const avant = m.onBeforeCompile;
      m.onBeforeCompile = (sh, r) => {
        avant?.call(m, sh, r);
        sh.uniforms.uTemps = temps;
        sh.vertexShader = 'uniform float uTemps;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float rafale = 0.65 + 0.35 * sin(uTemps * 0.37 + position.x * 0.02);
          float lent = sin(uTemps * 1.5 + position.x * 0.33 + position.z * 0.21);
          float vif = sin(uTemps * 4.1 + position.x * 1.7 + position.y * 2.3 + position.z * 1.1);
          float d = (lent * 0.7 + vif * 0.3) * ${VENT.toFixed(3)} * rafale;
          transformed.x += d; transformed.z += d * 0.45; transformed.y += vif * ${(VENT * 0.15).toFixed(3)};`);
      };
      m.customProgramCacheKey = () => 'arche-vent';
      m.needsUpdate = true;
    }
  });
  if (!feuille) return;   // modèle sans végétation (cube provisoire) : on ne fait rien

  // 2. les oiseaux, construits avec les classes three.js déjà chargées par le visualiseur
  const parent = feuille.parent;
  const Mesh = feuille.constructor, Objet = Object.getPrototypeOf(Mesh.prototype).constructor;
  const Geo = feuille.geometry.constructor, Attr = feuille.geometry.attributes.position.constructor;
  const Mat = [].concat(feuille.material)[0].constructor;

  // étendue du site, dans le repère du modèle (mètres)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, haut = -Infinity;
  parent.children.forEach(c => {
    if (!c.geometry) return;
    c.geometry.boundingBox || c.geometry.computeBoundingBox();
    const b = c.geometry.boundingBox.clone().applyMatrix4(c.matrix);
    x0 = Math.min(x0, b.min.x); x1 = Math.max(x1, b.max.x); z0 = Math.min(z0, b.min.z); z1 = Math.max(z1, b.max.z); haut = Math.max(haut, b.max.y);
  });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rayon = Math.min(x1 - x0, z1 - z0) * 0.36;

  const geo = pts => { const g = new Geo(); g.setAttribute('position', new Attr(new Float32Array(pts), 3)); g.computeVertexNormals(); return g; };
  const e = ENVERGURE / 2;
  const geoCorps = geo([0, 0, e * 0.45, -e * 0.07, 0, -e * 0.35, e * 0.07, 0, -e * 0.35,  0, 0, e * 0.45, 0, e * 0.06, -e * 0.3, -e * 0.07, 0, -e * 0.35]);
  const geoAileG = geo([0, 0, e * 0.15, 0, 0, -e * 0.2, -e, 0, -e * 0.08]);
  const geoAileD = geo([0, 0, e * 0.15, e, 0, -e * 0.08, 0, 0, -e * 0.2]);
  const mat = new Mat({ color: 0x2b2a26, roughness: 0.9, metalness: 0, side: 2 });

  const volees = [];
  for (let v = 0; v < VOLEES; v++) {
    const groupe = { phase: v * Math.PI, vitesse: 0.075 + v * 0.02, sens: v % 2 ? -1 : 1, alt: haut + 10 + v * 7, oiseaux: [] };
    for (let i = 0; i < OISEAUX; i++) {
      const b = new Objet(), corps = new Mesh(geoCorps, mat), g = new Mesh(geoAileG, mat), d = new Mesh(geoAileD, mat);
      [corps, g, d].forEach(m => { m.castShadow = false; m.receiveShadow = false; b.add(m); });
      b.userData = { g, d, dec: [(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 9], bat: Math.random() * 6, f: 7 + Math.random() * 2 };
      parent.add(b); groupe.oiseaux.push(b);
    }
    volees.push(groupe);
  }

  // 3. la boucle : on avance le temps et on redemande une image au visualiseur
  const debut = performance.now();
  let derniere = 0;   // 30 images par seconde suffisent : ça ménage la batterie des téléphones
  const pos = (gr, t) => {
    const a = gr.phase + gr.sens * t * gr.vitesse;
    return [cx + Math.cos(a) * rayon * (1 + 0.25 * Math.sin(a * 2.3)), gr.alt + Math.sin(a * 1.7) * 3, cz + Math.sin(a) * rayon * (1 + 0.2 * Math.cos(a * 1.6))];
  };
  const tour = now => {
    if (!mv.isConnected) return;
    requestAnimationFrame(tour);
    if (now - derniere < 33) return;
    derniere = now;
    const t = (now - debut) / 1000;
    temps.value = t;
    for (const gr of volees) {
      const p = pos(gr, t), q = pos(gr, t + 0.2), cap = Math.atan2(q[0] - p[0], q[2] - p[2]);
      gr.oiseaux.forEach((b, i) => {
        const u = b.userData, ondule = Math.sin(t * 0.8 + i) * 1.5;
        b.position.set(p[0] + u.dec[0] + ondule, p[1] + u.dec[1] + Math.sin(t * 1.3 + i) * 0.8, p[2] + u.dec[2]);
        b.rotation.set(0, cap, gr.sens * -0.25);
        const plane = Math.sin(t * 0.5 + u.bat) > 0.55;           // de temps en temps l'oiseau plane
        const ang = plane ? 0.12 : Math.sin(t * u.f + u.bat) * 0.75;
        u.g.rotation.z = ang; u.d.rotation.z = -ang;
      });
    }
    scene.queueRender();
  };
  requestAnimationFrame(tour);
}
