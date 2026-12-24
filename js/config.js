// Configuration. Rien de secret ici : l'adresse du script et la clé se saisissent dans l'app.
export const CONFIG = {
  // Nom écrit dans la colonne "Utilisateur" (prévu pour un futur 2e utilisateur)
  USER: 'Baptiste',

  HORS_PROJET_NAME: 'Hors projet',

  // Valeurs par défaut si l'onglet "App" est illisible
  DEFAULT_STAGES: [
    ['ESTUDIO PRESUPUESTO', false], ['DESARROLLO TÉCNICO', false], ['CORTE', false], ['MECANIZADO', false],
    ['ENCOLADO', false], ['LIJADO', false], ['IMPRIMACIÓN', true], ['LIJADO ENTRE CAPAS', false],
    ['LACADO', true], ['MONTAJE', false], ['PREPARACIÓN', false], ['ENTREGA', false],
  ],
  DEFAULT_HORS: ['Presupuestos / administración', 'Compras / desplazamientos', 'Orden / mantenimiento taller', 'Otro'],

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

  // Produits de finition (prix HT/L, voir l'onglet « Produits finition » du tableau de bord).
  // base = prix de la base ; cata/dil = [part en volume de la base, prix/L] ; la quantité saisie est en litres de BASE.
  RATE_HORAIRE: 25, // €/h utilisé pour le brouillon de facture
  CLEAN: { litresParEtape: 0.5, prix: 2.16 },
  FINISH_PRODUCTS: [
    { name: 'Appret Blanc P.U.', base: 4.90, cata: [0.5, 9.50], dil: [0.4, 3.50] },
    { name: 'Appret Blanc Hydro', base: 10.00 },
    { name: 'Finition Naturel Acrilyque', base: 9.18, cata: [0.25, 10.80], dil: [0.3, 3.50] },
    { name: 'Laque blanche P.U.', base: 9.98, cata: [0.5, 14.00], dil: [0.4, 3.50] },
    { name: 'Laque Blanche Brillo P.U.', base: 9.00, cata: [1, 9.00], dil: [0.5, 6.00] },
    { name: 'Laque P.U. Custom', base: 14.00, cata: [0.5, 14.00], dil: [0.4, 3.50] },
    { name: 'Laque Hydro Custom', base: 14.90 },
    { name: 'Finition Mate Hydro', base: 10.00 },
  ],

  LOCK_AFTER_BACKGROUND_SECONDS: 30,
  VERSION: '1.9.0',
};
