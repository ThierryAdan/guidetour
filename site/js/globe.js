const URL_PAYS = 'https://raw.githubusercontent.com/vasturiano/globe.gl/master/example/datasets/ne_110m_admin_0_countries.geojson';

const fiche = document.getElementById('fiche');
const champRecherche = document.getElementById('recherche');
const listePays = document.getElementById('liste-pays');
const boutonHasard = document.getElementById('hasard');
const zoneFavoris = document.getElementById('favoris');
const conteneurGlobe = document.getElementById('globe');

const ONGLETS = [
  { id: 'infos', titre: 'Infos' },
  { id: 'hotels', titre: 'Hôtels' },
  { id: 'restos', titre: 'Restos' },
  { id: 'avis', titre: 'Avis' },
  { id: 'vols', titre: 'Vols' }
];

let donneesPays = {};      // les infos de data/pays.json
let tousLesPays = [];      // toutes les formes de pays du globe
let paysSurvole = null;    // pays sous la souris
let paysSelectionne = null; // pays dont la fiche est ouverte
let ficheActuelle = null;  // { code, nom } du pays affiché
let ongletActuel = 'infos';


// ================= Petits outils =================

// Enlève les accents et les majuscules pour comparer
function sansAccents(texte) {
  return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Empêche le code HTML tapé par un visiteur (dans un avis) de s'exécuter
function proteger(texte) {
  const div = document.createElement('div');
  div.textContent = texte ?? '';
  return div.innerHTML;
}

// Lit et écrit dans la mémoire du navigateur (localStorage)
function lire(cle, valeurParDefaut) {
  try {
    const valeur = localStorage.getItem(cle);
    return valeur ? JSON.parse(valeur) : valeurParDefaut;
  } catch (erreur) {
    return valeurParDefaut;
  }
}

function ecrire(cle, valeur) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur));
  } catch (erreur) {
    // Mémoire indisponible (navigation privée) : on ignore
  }
}

// Code à 2 lettres d'un pays. Dans la carte, certains pays (ex. France) ont -99 :
// on essaie alors les autres codes. La Norvège n'en a aucun, on la règle à la main.
function codeDuPays(forme) {
  const p = forme.properties;
  for (const code of [p.ISO_A2, p.ISO_A2_EH, p.WB_A2]) {
    if (code && code !== '-99') {
      return code;
    }
  }
  if (p.ADMIN === 'Norway') {
    return 'NO';
  }
  return p.ADMIN;
}

// Nom en français si on l'a dans pays.json, sinon le nom anglais
function nomDuPays(forme) {
  const pays = donneesPays[codeDuPays(forme)];
  return pays ? pays.nom : forme.properties.ADMIN;
}

// Centre approximatif d'un pays : moyenne des points de son plus grand contour
function centreDuPays(forme) {
  const geometrie = forme.geometry;
  const polygones = geometrie.type === 'Polygon' ? [geometrie.coordinates] : geometrie.coordinates;

  let contour = polygones[0][0];
  for (const polygone of polygones) {
    if (polygone[0].length > contour.length) {
      contour = polygone[0];
    }
  }

  let lat = 0;
  let lng = 0;
  for (const point of contour) {
    lng += point[0];
    lat += point[1];
  }
  return { lat: lat / contour.length, lng: lng / contour.length };
}


// ================= Le globe =================

const monGlobe = Globe()
  .globeImageUrl('https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg')
  .backgroundImageUrl('https://unpkg.com/three-globe/example/img/night-sky.png')
  (conteneurGlobe);

// Le globe tourne tout seul tant qu'aucune fiche n'est ouverte
monGlobe.controls().autoRotate = true;
monGlobe.controls().autoRotateSpeed = 0.4;

// Le globe prend la taille de sa zone (et s'adapte si on redimensionne)
function ajusterTaille() {
  monGlobe.width(conteneurGlobe.clientWidth).height(conteneurGlobe.clientHeight);
}
ajusterTaille();
window.addEventListener('resize', ajusterTaille);

function couleurPays(forme) {
  if (forme === paysSelectionne) return 'rgba(255, 170, 60, 0.75)';
  if (forme === paysSurvole) return 'rgba(74, 144, 217, 0.6)';
  // En bleu : les pays qui ont des hôtels ou des restos (fiche complète)
  const pays = donneesPays[codeDuPays(forme)];
  if (pays && ((pays.hotels && pays.hotels.length) || (pays.restos && pays.restos.length))) {
    return 'rgba(74, 144, 217, 0.3)';
  }
  return 'rgba(200, 200, 200, 0.15)';
}

function hauteurPays(forme) {
  if (forme === paysSelectionne) return 0.06;
  if (forme === paysSurvole) return 0.04;
  return 0.01;
}

// Redessine les couleurs (après un survol ou une sélection)
function rafraichirCouleurs() {
  monGlobe.polygonAltitude(hauteurPays).polygonCapColor(couleurPays);
}

// Sélectionne un pays : le surligne, tourne le globe vers lui et ouvre sa fiche
function choisirPays(forme) {
  const code = codeDuPays(forme);
  const pays = donneesPays[code];

  paysSelectionne = forme;
  rafraichirCouleurs();

  const centre = pays && pays.lat !== undefined ? pays : centreDuPays(forme);
  monGlobe.pointOfView({ lat: centre.lat, lng: centre.lng, altitude: 1.8 }, 1000);

  afficherFiche(code, nomDuPays(forme), 'infos');
}


// ================= La fiche pays =================

function etoiles(note) {
  return '★'.repeat(note) + '☆'.repeat(5 - note);
}

function lienCarte(nom, ville) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(nom + ' ' + ville);
}

// Ville où chercher : la capitale (sans les précisions entre parenthèses)
function villeDuPays(pays, nom) {
  if (!pays || !pays.capitale || pays.capitale === '—') {
    return null;
  }
  return pays.capitale.split(' (')[0].split(',')[0].trim() + ', ' + nom;
}

// Boutons de recherche quand on n'a pas encore de sélection pour ce pays
function liensDeRecherche(type, ville) {
  if (!ville) {
    return '<p class="vide">Pas d\'hébergement ni de restaurant à proposer ici.</p>';
  }
  const carte = texte => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(texte + ' ' + ville);
  const liens = type === 'hotels'
    ? [
        ['🛏 Auberges de jeunesse', carte('auberge de jeunesse')],
        ['🏨 Hôtels pas chers', carte('hôtel pas cher')],
        ['🔎 Chercher sur Booking', 'https://www.booking.com/searchresults.html?ss=' + encodeURIComponent(ville)]
      ]
    : [
        ['🍜 Restos pas chers', carte('restaurant pas cher')],
        ['🌮 Cuisine de rue', carte('street food')],
        ['☕ Cafés', carte('café')]
      ];

  return `
    <p class="vide">Pas encore de sélection pour ce pays. Cherche directement à <strong>${proteger(ville)}</strong> :</p>
    <div class="liens-recherche">
      ${liens.map(([texte, url]) => `<a class="bouton" href="${url}" target="_blank" rel="noopener">${texte}</a>`).join('')}
    </div>
  `;
}

// Liste d'hôtels ou de restos
function sectionLieux(liste, type, ville) {
  if (!liste || liste.length === 0) {
    return liensDeRecherche(type, ville);
  }

  const elements = liste.map(lieu => `
    <li>
      <strong>${proteger(lieu.nom)}</strong> — ${proteger(lieu.ville)}<br>
      ${lieu.specialite ? proteger(lieu.specialite) + ' · ' : ''}
      <span class="prix">${proteger(lieu.prix)}</span> ·
      <a href="${lienCarte(lieu.nom, lieu.ville)}" target="_blank" rel="noopener">Voir sur la carte</a>
    </li>
  `).join('');

  return `<ul class="liste">${elements}</ul>
    <p class="petit">Prix indicatifs : vérifie les tarifs et les horaires avant de réserver.</p>`;
}

// Avis de pays.json + avis laissés par les visiteurs sur cet ordinateur
function sectionAvis(code, pays) {
  const avisFichier = (pays && pays.avis) || [];
  const avisVisiteurs = lire('avis-' + code, []);
  const tousLesAvis = avisFichier.concat(avisVisiteurs);

  let html = '';
  if (tousLesAvis.length === 0) {
    html += '<p class="vide">Aucun avis pour l\'instant. Sois le premier !</p>';
  } else {
    const total = tousLesAvis.reduce((somme, avis) => somme + avis.note, 0);
    const moyenne = (total / tousLesAvis.length).toFixed(1);
    html += `<p><span class="etoiles">${etoiles(Math.round(moyenne))}</span> ${moyenne} / 5 (${tousLesAvis.length} avis)</p>`;
    html += '<ul class="liste">' + tousLesAvis.map(avis => `
      <li>
        <span class="etoiles">${etoiles(avis.note)}</span> <strong>${proteger(avis.auteur)}</strong><br>
        ${proteger(avis.texte)}
      </li>
    `).join('') + '</ul>';
  }

  html += `
    <form id="form-avis">
      <input name="auteur" placeholder="Ton prénom" maxlength="30" required>
      <select name="note" aria-label="Note">
        <option value="5">★★★★★ Excellent</option>
        <option value="4">★★★★☆ Très bien</option>
        <option value="3">★★★☆☆ Bien</option>
        <option value="2">★★☆☆☆ Moyen</option>
        <option value="1">★☆☆☆☆ Décevant</option>
      </select>
      <textarea name="texte" placeholder="Ton avis sur ce pays..." maxlength="300" required></textarea>
      <button type="submit" class="bouton">Publier mon avis</button>
    </form>
    <p class="petit">Ton avis est enregistré dans ce navigateur seulement.</p>
  `;
  return html;
}

// Liens pour chercher des billets d'avion
function sectionVols(destination) {
  const recherche = encodeURIComponent('Vols vers ' + destination);
  return `
    <p>Trouve un billet vers <strong>${proteger(destination)}</strong> :</p>
    <p><a class="bouton" href="https://www.google.com/travel/flights?q=${recherche}" target="_blank" rel="noopener">✈ Chercher sur Google Flights</a></p>
    <p class="astuce">Astuce : compare plusieurs dates, les prix changent beaucoup d'un jour à l'autre.</p>
  `;
}

function afficherFiche(code, nom, onglet) {
  ficheActuelle = { code, nom };
  const pays = donneesPays[code];
  const favori = lire('favoris', []).includes(code);

  const infos = pays
    ? `
      <p><strong>Capitale :</strong> ${proteger(pays.capitale)}</p>
      <p><strong>Langue :</strong> ${proteger(pays.langue)}</p>
      <p><strong>Monnaie :</strong> ${proteger(pays.monnaie)}</p>
    `
    : '<p class="vide">Pas encore d\'informations pour ce pays.</p>';

  fiche.innerHTML = `
    <div class="fiche-haut">
      <h2>${proteger(nom)}</h2>
      <button class="favori ${favori ? 'actif' : ''}" data-action="favori"
        title="${favori ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${favori ? '★' : '☆'}</button>
      <button data-action="fermer" aria-label="Fermer">✕</button>
    </div>
    <nav class="onglets">
      ${ONGLETS.map(o => `<button class="onglet" data-onglet="${o.id}">${o.titre}</button>`).join('')}
    </nav>
    <section data-section="infos">${infos}</section>
    <section data-section="hotels">${sectionLieux(pays && pays.hotels, 'hotels', villeDuPays(pays, nom))}</section>
    <section data-section="restos">${sectionLieux(pays && pays.restos, 'restos', villeDuPays(pays, nom))}</section>
    <section data-section="avis">${sectionAvis(code, pays)}</section>
    <section data-section="vols">${sectionVols(pays ? pays.capitale : nom)}</section>
  `;

  montrerOnglet(onglet);
  fiche.classList.add('visible');
  monGlobe.controls().autoRotate = false;
}

function montrerOnglet(id) {
  ongletActuel = id;
  fiche.querySelectorAll('.onglet').forEach(bouton => {
    bouton.classList.toggle('actif', bouton.dataset.onglet === id);
  });
  fiche.querySelectorAll('section').forEach(section => {
    section.hidden = section.dataset.section !== id;
  });
}

function fermerFiche() {
  fiche.classList.remove('visible');
  ficheActuelle = null;
  paysSelectionne = null;
  rafraichirCouleurs();
  monGlobe.controls().autoRotate = true;
}

function afficherMessage(titre, texte) {
  ficheActuelle = null;
  fiche.innerHTML = `
    <div class="fiche-haut">
      <h2>${proteger(titre)}</h2>
      <button data-action="fermer" aria-label="Fermer">✕</button>
    </div>
    <p>${proteger(texte)}</p>
  `;
  fiche.classList.add('visible');
}

// Clics dans la fiche : fermer, favori, onglets
fiche.addEventListener('click', evenement => {
  const bouton = evenement.target.closest('button');
  if (!bouton) return;

  if (bouton.dataset.action === 'fermer') {
    fermerFiche();
  } else if (bouton.dataset.action === 'favori') {
    basculerFavori(ficheActuelle.code);
    afficherFiche(ficheActuelle.code, ficheActuelle.nom, ongletActuel);
  } else if (bouton.dataset.onglet) {
    montrerOnglet(bouton.dataset.onglet);
  }
});

// Envoi d'un avis
fiche.addEventListener('submit', evenement => {
  evenement.preventDefault();
  const champs = evenement.target.elements;
  const avis = {
    auteur: champs.auteur.value.trim(),
    note: Number(champs.note.value),
    texte: champs.texte.value.trim()
  };
  if (!avis.auteur || !avis.texte) return;

  const cle = 'avis-' + ficheActuelle.code;
  const liste = lire(cle, []);
  liste.push(avis);
  ecrire(cle, liste);

  afficherFiche(ficheActuelle.code, ficheActuelle.nom, 'avis');
});

// Touche Échap pour fermer la fiche
document.addEventListener('keydown', evenement => {
  if (evenement.key === 'Escape') {
    fermerFiche();
  }
});


// ================= Favoris =================

function basculerFavori(code) {
  let favoris = lire('favoris', []);
  if (favoris.includes(code)) {
    favoris = favoris.filter(c => c !== code);
  } else {
    favoris.push(code);
  }
  ecrire('favoris', favoris);
  afficherFavoris();
}

function afficherFavoris() {
  const favoris = lire('favoris', []);
  zoneFavoris.innerHTML = '';

  for (const code of favoris) {
    const forme = tousLesPays.find(p => codeDuPays(p) === code);
    if (!forme) continue;

    const puce = document.createElement('button');
    puce.className = 'puce';
    puce.textContent = '★ ' + nomDuPays(forme);
    puce.addEventListener('click', () => choisirPays(forme));
    zoneFavoris.appendChild(puce);
  }
}


// ================= Recherche et hasard =================

function remplirSuggestions() {
  const noms = tousLesPays.map(nomDuPays).sort((a, b) => a.localeCompare(b, 'fr'));
  for (const nom of noms) {
    const option = document.createElement('option');
    option.value = nom;
    listePays.appendChild(option);
  }
}

// Cherche d'abord le nom exact, puis un nom qui commence pareil (français ou anglais)
function trouverPays(texte) {
  const recherche = sansAccents(texte);
  const noms = forme => [sansAccents(nomDuPays(forme)), sansAccents(forme.properties.ADMIN)];

  return tousLesPays.find(forme => noms(forme).includes(recherche))
    || tousLesPays.find(forme => noms(forme).some(nom => nom.startsWith(recherche)));
}

// S'active avec Entrée ou en choisissant une suggestion
champRecherche.addEventListener('change', () => {
  if (champRecherche.value.trim() === '') return;

  const forme = trouverPays(champRecherche.value);
  if (forme) {
    choisirPays(forme);
  } else {
    afficherMessage('Pays introuvable', 'Essaie un autre nom.');
  }
});

boutonHasard.addEventListener('click', () => {
  if (tousLesPays.length === 0) return;
  const forme = tousLesPays[Math.floor(Math.random() * tousLesPays.length)];
  champRecherche.value = '';
  choisirPays(forme);
});


// ================= Chargement des données =================

Promise.all([
  fetch('data/pays.json')
    .then(reponse => reponse.json())
    .catch(() => {
      console.error('Impossible de charger data/pays.json. Ouvre le site avec Live Server.');
      return {};
    }),
  fetch(URL_PAYS).then(reponse => reponse.json())
]).then(([donnees, geo]) => {
  donneesPays = donnees;
  tousLesPays = geo.features;

  remplirSuggestions();
  afficherFavoris();

  monGlobe
    .polygonsData(tousLesPays)
    .polygonAltitude(hauteurPays)
    .polygonCapColor(couleurPays)
    .polygonSideColor(() => 'rgba(0, 100, 0, 0.1)')
    .polygonStrokeColor(() => '#ffffff')
    .polygonsTransitionDuration(300)
    .polygonLabel(forme => nomDuPays(forme))
    .onPolygonHover(forme => {
      paysSurvole = forme;
      conteneurGlobe.style.cursor = forme ? 'pointer' : '';
      rafraichirCouleurs();
    })
    .onPolygonClick(forme => choisirPays(forme));
});
