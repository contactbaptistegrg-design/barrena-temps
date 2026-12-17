// Configuration. Rien de secret ici : l'adresse du script et la clé se saisissent dans l'app.
export const CONFIG = {
  // Nom écrit dans la colonne "Utilisateur" (prévu pour un futur 2e utilisateur)
  USER: 'Baptiste',

  HORS_PROJET_NAME: 'Hors projet',

  // Valeurs par défaut si l'onglet "App" est illisible
  DEFAULT_STAGES: [
    ['ETUDE DEVIS', false], ['ETUDE TECHNIQUE', false], ['DEBIT', false], ['USINAGE', false],
    ['ENCOLLAGE', false], ['PONCAGE', false], ['FOND/APRET', true], ['EGRENNAGE', false],
    ['VERNI/LAQUE', true], ['MONTAGE', false], ['PREPARATION', false], ['LIVRAISON', false],
  ],
  DEFAULT_HORS: ['Devis / administratif', 'Achats / déplacements', 'Rangement / entretien atelier', 'Autre'],

  // Catégories de l'onglet « Charges » (colonne Catégorie)
  CATEGORIES: ['Achats / Matières', 'Atelier / Loyer', 'Restauration', 'Administratif', 'Déplacements', 'Autres'],
  VAT_RATES: [0.21, 0.1, 0.04, 0],

  // Fournisseurs courants : nom écrit dans « Charges », catégorie, TVA habituelle, mots-clés pour reconnaître le nom tapé.
  SUPPLIERS: [
    { name: 'JUCARSA S.L.', cat: 'Achats / Matières', vat: 0.21, keys: ['jucarsa'] },
    { name: 'SALIMER S.A.', cat: 'Achats / Matières', vat: 0.21, keys: ['salimer'] },
    { name: 'SPANESI LEVANTE S.L.', cat: 'Achats / Matières', vat: 0.21, keys: ['spanesi'] },
    { name: 'BARNISOR', cat: 'Achats / Matières', vat: 0.21, keys: ['barnisor'] },
    { name: 'PINTURA SCORA', cat: 'Achats / Matières', vat: 0.21, keys: ['scora', 'cora'] },
    { name: 'WURTH', cat: 'Achats / Matières', vat: 0.21, keys: ['wurth', 'würth'] },
    { name: 'TECNIMAN', cat: 'Achats / Matières', vat: 0.21, keys: ['tecniman'] },
    { name: 'LEROY MERLIN', cat: 'Achats / Matières', vat: 0.21, keys: ['leroy'] },
    { name: 'BAUHAUS', cat: 'Achats / Matières', vat: 0.21, keys: ['bauhaus'] },
    { name: 'PASTOLI S.L.', cat: 'Atelier / Loyer', vat: 0.21, keys: ['pastoli'] },
    { name: 'LARA D FLORMAN CHIARRONE', cat: 'Restauration', vat: 0.21, keys: ['florman', 'chiarrone'] },
    { name: 'LA COOPERATIVA', cat: 'Restauration', vat: 0.21, keys: ['cooperativa'] },
    { name: 'CASES', cat: 'Administratif', vat: 0.21, keys: ['cases'] },
    { name: 'GENERALI', cat: 'Administratif', vat: 0.21, keys: ['generali'] },
    { name: 'INFOMANIAK', cat: 'Administratif', vat: 0.21, keys: ['infomaniak'] },
    { name: 'ANTHROPIC', cat: 'Administratif', vat: 0.21, keys: ['anthropic'] },
    { name: 'TGSS', cat: 'Administratif', vat: 0, keys: ['tgss'] },
    { name: 'EESS CAMPANAR (gasoil)', cat: 'Déplacements', vat: 0.21, keys: ['campanar', 'gasol'] },
  ],

  // Module Commercial : listes proposées (remplacées par celles de l'onglet « App » du Drive si elles sont remplies, colonnes L à Q)
  COM: {
    TYPES: ['Cuisine', 'Dressing / armoire', 'Séjour / TV / bibliothèque'],
    MATERIALS: ['Mélaminé', 'Laqué', 'Plaqué bois', 'Stratifié (HPL)', 'Chêne massif', 'Noyer massif', 'MDF peint', 'Contreplaqué bouleau', 'Verre / miroir', 'Plan de travail pierre / quartz'],
    FINISHES: ['Mat', 'Satiné', 'Brillant', 'Huilé', 'Vernis', 'Brut'],
    OPTIONS: ['Poignées intégrées (gola)', 'Push-open', 'Charnières soft-close', 'Tiroirs soft-close', 'Éclairage LED', 'Miroir', 'Portes coulissantes'],
    ZONES: ['Cuisine', 'Salon / séjour', 'Chambre', 'Salle de bain', 'Entrée', 'Couloir', 'Terrasse / extérieur', 'Autre'],
    SOURCES: ['Recommandation', 'Réseau / BNI', 'Architecte / décorateur', 'Agence immobilière', 'Web / Instagram', 'Autre'],
    STATUSES: ['Visite faite', 'Devis envoyé', 'Relance', 'Gagné', 'Perdu'],
  },

  LOCK_AFTER_BACKGROUND_SECONDS: 30,
  VERSION: '1.4.0',
};
