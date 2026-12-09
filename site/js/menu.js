// =========================================================
// Menu latéral : logo + anneau (adapté de la maquette Figma de Zak)
// Ce fichier est chargé APRÈS globe.js : il peut donc utiliser
// afficherFiche, afficherMessage et ficheActuelle définis là-bas.
// =========================================================

const logoBtn = document.getElementById('logoBtn');
const hint = document.getElementById('hint');
const ringWrap = document.getElementById('ringWrap');
const ring = document.getElementById('ring');

// 1) Clic sur le logo : l'anneau apparaît, le texte et la flèche disparaissent
logoBtn.addEventListener('click', () => {
  ringWrap.classList.add('visible');
  hint.classList.add('hidden');
});

// 2) Curseur (ou clavier) sur une partie : l'anneau arrête de tourner.
//    Quand le curseur part, l'anneau recommence à tourner.
ring.querySelectorAll('.seg').forEach(seg => {
  seg.addEventListener('mouseenter', () => ring.classList.add('paused'));
  seg.addEventListener('mouseleave', () => ring.classList.remove('paused'));
  seg.addEventListener('focus', () => ring.classList.add('paused'));
  seg.addEventListener('blur', () => ring.classList.remove('paused'));

  // 3) Clic sur une partie
  seg.addEventListener('click', evenement => {
    evenement.preventDefault();
    const cible = seg.dataset.cible; // recherche, avis, hotels ou vols
    seg.blur(); // enlève la couleur de sélection après le clic

    // « recherche » : on place le curseur dans la barre de recherche
    if (cible === 'recherche') {
      champRecherche.focus();
      return;
    }

    // avis / hotels / billets : on ouvre l'onglet de la fiche du pays choisi
    if (ficheActuelle) {
      afficherFiche(ficheActuelle.code, ficheActuelle.nom, cible);
    } else {
      afficherMessage('Choisis d\'abord un pays', 'Clique sur un pays du globe ou cherche-le, puis reviens dans le menu.');
      champRecherche.focus();
    }
  });
});
