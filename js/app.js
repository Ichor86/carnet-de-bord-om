    const REAL_KEY = 'office_ops_v1_clean';
    const DEMO_KEY = 'office_ops_demo_state';
    const DEMO_FLAG = 'office_ops_demo_on';
    // Démonstration : données fictives rangées à part, les vraies ne sont jamais touchées
    const IS_DEMO = (() => {
      try { return !(document.getElementById('snapshotData').textContent || '').trim() && localStorage.getItem(DEMO_FLAG) === '1' && !!localStorage.getItem(DEMO_KEY); }
      catch (e) { return false; }
    })();
    const STORAGE_KEY = IS_DEMO ? DEMO_KEY : REAL_KEY;
    const defaultData = {
      config: {
        title: 'Carnet de bord OM',
        subtitle: "Organise le quotidien du bureau, des équipes et des contrats de l'entreprise depuis un point d'entrée unique.",
        colors: { accent: '#190bd5', accent2: '#190bd5', accent3: '#190bd5' },
        catFlotte: ['Ordinateur', 'Écran', 'Téléphone', 'Accessoire'],
        catLicences: ['Productivité', 'Design', 'Sécurité', 'Tech'],
        catLocaux: ['Maintenance', 'Ménage & Propreté', 'Fournitures', 'Sécurité & Accès', 'Vie de bureau'],
        catEvents: ['Séminaire', 'Afterwork', 'Team Building', 'Communication interne', 'Conférence'],
        catAdmin: ['Contrat', 'Assurance', 'Procédure interne', 'Déplacement', 'Autre'],
        catDemandes: ['Chauffage / Clim', 'Imprimante', 'Badge & accès', 'Wifi & réseau', 'Ménage', 'Mobilier & équipement', 'Plomberie / Électricité', 'Autre'],
        fiscalStartMonth: 1,
        modules: { vehicules: false, pv: false },
        sites: [],
        migratedV7: true,
        migratedV12: true,
        budgetCarry: [],
        budgetDismiss: [],
        budgets: [
          { id: 'b_admin', name: 'Contrats & Admin', amount: 0, types: ['admin'], categories: [] },
          { id: 'b_events', name: 'Événementiel & Comm', amount: 0, types: ['events'], categories: [] },
          { id: 'b_it', name: 'IT (flotte & licences)', amount: 0, types: ['flotte', 'licences'], categories: [] },
          { id: 'b_locaux', name: 'Locaux, prestataires & interventions', amount: 0, types: ['locaux', 'demandes', 'bail', 'consommables', 'securite'], categories: [] },
          { id: 'b_stockage', name: 'Stockage externe', amount: 0, types: ['stock_espaces', 'stock_mouvements'], categories: [] },
          { id: 'b_auto', name: 'Parc automobile', amount: 0, types: ['vehicules'], categories: [] },
          { id: 'b_mission', name: 'Frais de mission & déplacements', amount: 0, types: ['deplacements', 'notes_frais'], categories: [] },
          { id: 'b_qvt', name: 'QVT & RSE', amount: 0, types: ['qvt'], categories: [] }
        ],
        statuses: ['Attribué', 'En stock', 'À commander', 'Devis', 'Commandé', 'Livré', 'Facturé', 'En réparation', 'Bloqué', 'Contrat actif', 'Intervention prévue', 'À relancer']
      },
      items: [],
      checklists: [],
      logs: []
    };

    // Vue lecteur : si le fichier contient un instantané, on est en lecture seule
    // et on ne touche jamais au localStorage (pour ne pas écraser les données du propriétaire).
    let SNAPSHOT = null;
    try {
      const raw = (document.getElementById('snapshotData') || {}).textContent || '';
      if (raw.trim()) SNAPSHOT = JSON.parse(raw);
    } catch (e) { SNAPSHOT = null; }
    let IS_READER = !!SNAPSHOT;          // vrai pour un fichier instantané ou un lecteur en direct
    const IS_SNAPSHOT_FILE = IS_READER;

    const store = {
      get(k) { if (IS_READER) return null; try { return localStorage.getItem(k); } catch (e) { return null; } },
      set(k, v) { if (IS_READER) return; try { localStorage.setItem(k, v); } catch (e) {} },
      remove(k) { if (IS_READER) return; try { localStorage.removeItem(k); } catch (e) {} }
    };

    function esc(v) {
      return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function migrateItem(i) {
      if (i && i.type === 'flotte' && i.x && !i.x.mode) i.x.mode = i.x.leaseEnd ? 'Location' : 'Achat';
      return i;
    }
    function normalizeState(s) {
      const base = JSON.parse(JSON.stringify(defaultData));
      if (!s || typeof s !== 'object') return { ...base, meta: {} };
      const cfg = s.config || {};
      const out = {
        ...base,
        ...s,
        config: { ...base.config, ...cfg, ...(cfg.title === 'Office Management & Ops' || cfg.title === 'Office Ops' ? { title: 'Carnet de bord OM' } : {}), colors: { ...base.config.colors, ...(cfg.colors || {}) } },
        items: Array.isArray(s.items) ? s.items.map(migrateItem) : [],
        checklists: Array.isArray(s.checklists) ? s.checklists : base.checklists,
        logs: [],
        meta: (s.meta && typeof s.meta === 'object') ? s.meta : {}
      };
      out.config.modules = { ...base.config.modules, ...(cfg.modules || {}) };
      // Mise à niveau des données d'avant les nouveaux modules : on range les nouvelles rubriques dans les familles existantes
      if (!cfg.migratedV7 && Array.isArray(cfg.budgets)) {
        const b = out.config.budgets;
        const loc = b.find(l => l.id === 'b_locaux');
        if (loc) ['bail', 'consommables', 'securite'].forEach(t => { if (!loc.types.includes(t)) loc.types.push(t); });
        if (!b.some(l => l.id === 'b_stockage')) b.push({ id: 'b_stockage', name: 'Stockage externe', amount: 0, types: ['stock_espaces', 'stock_mouvements'], categories: [] });
        if (!b.some(l => l.id === 'b_auto')) b.push({ id: 'b_auto', name: 'Parc automobile', amount: 0, types: ['vehicules'], categories: [] });
      }
      out.config.migratedV7 = true;
      // v12 : on retire les deux checklists vides créées par défaut dans les anciennes versions
      if (!cfg.migratedV12) out.checklists = out.checklists.filter(c => !((c.id === 'onboarding' || c.id === 'offboarding') && !(c.tasks || []).length));
      out.config.migratedV12 = true;
      linkPeople(out);
      ensureChecklistMeta(out);
      return out;
    }

    let state;
    if (IS_READER) {
      state = normalizeState(SNAPSHOT.state);
    } else {
      let saved = null;
      try { saved = JSON.parse(store.get(STORAGE_KEY)); } catch (e) { saved = null; }
      state = normalizeState(saved);
    }
    let isReadonly = IS_READER;
    let viewMode = store.get('office_ops_view') || 'list';
    let hideDone = store.get('office_ops_hide_done') === 'true';

    const savedTheme = store.get('office_ops_theme');
    if (savedTheme === 'dark' || savedTheme === 'light') document.documentElement.setAttribute('data-theme', savedTheme);
    if (IS_READER) document.body.classList.add('is-readonly', 'is-reader');

    // =====================================================================
    // Registre des modules : chaque rubrique est décrite ici (statuts, champs,
    // alertes…). Le reste de l'outil (listes, Kanban, alertes, calendrier,
    // budgets, recherche, partage) s'appuie sur ce registre.
    // =====================================================================
    const SPACES = [
      { key: 'pilotage', icon: '📊', label: 'Pilotage' },
      { key: 'batiment', icon: '🏢', label: 'Bâtiment' },
      { key: 'equipe', icon: '👥', label: 'Équipe' },
      { key: 'it', icon: '💻', label: 'IT' },
      { key: 'contrats', icon: '📄', label: 'Contrats & finances', short: 'Contrats' },
      { key: 'stockage', icon: '📦', label: 'Stockage' },
      { key: 'auto', icon: '🚗', label: 'Parc auto', short: 'Auto' }
    ];

    const TYPES = {
      demandes: {
        space: 'batiment', label: 'Demandes', full: 'Demandes & incidents', icon: '🛠️', color: '#0EA5E9',
        desc: 'Ce que les collègues signalent.',
        statuses: ['Nouvelle', 'En cours', 'En attente prestataire', 'Résolue', 'Annulée'], done: ['Résolue'], closed: ['Annulée'],
        catKey: 'catDemandes', collab: 'Demandé par', ph: ['Ex : Clim en panne salle Jupiter, imprimante bloquée…', 'Ex : Détail du problème, ce qui a déjà été tenté…']
      },
      locaux: {
        space: 'batiment', label: 'Prestataires', full: 'Prestataires des locaux', icon: '🏢', color: '#1E8FD0',
        desc: 'Les prestataires qui font tourner les bureaux et leurs contrats.',
        statuses: ['Devis', 'Commandé', 'Intervention prévue', 'À relancer', 'Contrat actif', 'Livré', 'Facturé', 'Bloqué'], done: ['Contrat actif', 'Livré', 'Facturé'], closed: [],
        catKey: 'catLocaux', recurring: true, ph: ['Ex : Ménage bureaux, Maintenance clim, Courrier La Poste…', 'Ex : Fréquence de passage, contact astreinte, délai d’intervention prévu…']
      },
      bail: {
        space: 'batiment', label: 'Bail', full: 'Bail & bailleur', icon: '🏠', color: '#0F766E',
        statuses: ['En cours', 'À renégocier', 'Congé donné', 'Terminé'], done: ['En cours'], closed: ['Terminé'],
        cats: ['Bail commercial', 'Bail professionnel', 'Bail dérogatoire', 'Sous-location', 'Coworking', 'Autre'],
        recurring: true, notice: true, add: 'Ajouter un bail',
        desc: 'Le bail de chaque site, avec ses échéances et ses charges.',
        ph: ['Ex : Bureaux Paris 11e', 'Ex : Clauses particulières, dépôt de garantie, indexation…'],
        fields: [
          { k: 'landlord', label: 'Bailleur', type: 'text', sub: true },
          { k: 'agency', label: 'Agence / gestionnaire (contact)', type: 'text', private: true },
          { k: 'due', label: 'Prochaine échéance (fin ou triennale)', type: 'date' },
          { k: 'charges', label: 'Provision de charges (€ / mois)', type: 'number', money: true },
          { k: 'chargesReg', label: 'Prochaine régularisation des charges', type: 'date', date: { label: 'Régularisation des charges', kind: 'check', high: 7, med: 30 } }
        ]
      },
      acces: {
        space: 'batiment', label: 'Accès', full: 'Badges, clés & accès', icon: '🔑', color: '#B45309',
        statuses: ['Actif', 'À restituer', 'Restitué', 'Perdu', 'Désactivé'], done: ['Actif'], closed: ['Restitué', 'Désactivé'],
        cats: ['Badge', 'Clé', 'Code', 'Télécommande', 'Accès parking', 'Autre'], collab: 'Titulaire', budget: false, add: 'Ajouter un accès', addAnother: true,
        desc: 'Qui détient quel badge, quelle clé ou quel accès.',
        ph: ['Ex : Badge entrée principale', 'Ex : Droits (étages, horaires)…'],
        fields: [
          { k: 'ident', label: 'N° de badge / de clé (jamais un code)', type: 'text', sub: true, private: true },
          { k: 'handedAt', label: 'Remis le', type: 'date' },
          { k: 'codeChanged', label: 'Code changé le (pour un code)', type: 'date', sub: true }
        ]
      },
      securite: {
        space: 'batiment', label: 'Sécurité', full: 'Sécurité & conformité', icon: '🧯', color: '#DC2626',
        statuses: ['À jour', 'À planifier', 'Planifié', 'Réserves à lever', 'Non conforme'], done: ['À jour'], closed: [],
        cats: ['Incendie', 'Électricité', 'Évacuation', 'DUERP & prévention', 'Affichages obligatoires', 'Premiers secours', 'Accessibilité', 'Registre de sécurité', 'Autre'],
        budget: true, add: 'Ajouter un contrôle',
        desc: 'Les contrôles obligatoires des locaux et leur prochaine échéance.',
        ph: ['Ex : Vérification des extincteurs', 'Ex : Observations du dernier rapport, réserves…'],
        fields: [
          { k: 'lastDate', label: 'Dernier contrôle / dernière mise à jour', type: 'date', sub: true },
          { k: 'period', label: 'Périodicité (mois)', type: 'number', def: 12 },
          { k: 'nextDate', label: 'Prochaine échéance (calculée si vide)', type: 'date' },
          { k: 'provider', label: 'Organisme / prestataire', type: 'text', sub: true }
        ]
      },
      consommables: {
        space: 'batiment', label: 'Consommables', full: 'Fournitures & consommables', icon: '☕', color: '#A16207',
        statuses: ['En stock', 'À commander', 'Commandé'], done: ['En stock'], closed: [],
        cats: ['Café & boissons', 'Fournitures de bureau', 'Entretien & hygiène', 'Papeterie & impression', 'Premiers secours', 'Autre'],
        stock: { qty: 'qty', min: 'min' }, add: 'Ajouter un article', addAnother: true,
        desc: 'Le stock des fournitures, avec une alerte quand il faut commander.',
        ph: ['Ex : Capsules café', 'Ex : Référence, conditionnement…'],
        fields: [
          { k: 'qty', label: 'Quantité en stock', type: 'number' },
          { k: 'min', label: 'Seuil d’alerte', type: 'number' },
          { k: 'unit', label: 'Unité', type: 'text', ph: 'boîtes, paquets…' },
          { k: 'supplier', label: 'Fournisseur', type: 'text', sub: true }
        ]
      },
      admin: {
        space: 'contrats', label: 'Contrats', full: 'Contrats & documents administratifs', icon: '📄', color: '#10B981',
        desc: 'Les contrats et documents administratifs à suivre et à renouveler.',
        statuses: ['À signer / En cours', 'Contrat actif', 'À renouveler', 'À relancer', 'Bloqué', 'Résilié / Archivé'], done: ['Contrat actif'], closed: ['Résilié / Archivé'],
        catKey: 'catAdmin', recurring: true, notice: true, defaultStatus: 'Contrat actif',
        ph: ['Ex : Assurance locaux AXA, Contrat La Poste, Procédure notes de frais…', 'Ex : Numéro de police, conditions…']
      },
      devis: {
        space: 'contrats', label: 'Devis', full: 'Devis & mise en concurrence', icon: '⚖️', color: '#4F46E5',
        statuses: ['Consultation en cours', 'Devis reçus', 'Décision prise', 'Abandonné'], done: ['Décision prise'], closed: ['Abandonné'],
        cats: ['Prestataire', 'Achat matériel', 'Travaux', 'Événement', 'Stockage & transport', 'Autre'], budget: false, offers: true, add: 'Nouvelle consultation',
        desc: 'Les devis comparés côte à côte et le choix retenu.',
        ph: ['Ex : Prestataire ménage 2027', 'Ex : Critères de choix, besoins…'],
        fields: [
          { k: 'deadline', label: 'Décision attendue le', type: 'date', date: { label: 'Décision', kind: 'check', high: 3, med: 14 } }
        ]
      },
      sinistres: {
        space: 'contrats', label: 'Sinistres', full: 'Sinistres & assurances', icon: '🛟', color: '#0369A1',
        statuses: ['À déclarer', 'Déclaré', 'Expertise', 'Indemnisation en cours', 'Indemnisé', 'Refusé', 'Clos'], done: ['Indemnisé', 'Clos'], closed: ['Refusé'],
        cats: ['Dégât des eaux', 'Vol / effraction', 'Incendie', 'Bris de matériel', 'Responsabilité civile', 'Véhicule', 'Autre'], budget: false, add: 'Déclarer un sinistre',
        desc: 'Les sinistres déclarés à l’assurance, jusqu’à l’indemnisation.',
        ph: ['Ex : Fuite plafond salle de réunion', 'Ex : Circonstances, pièces envoyées…'],
        fields: [
          { k: 'eventDate', label: 'Date du sinistre', type: 'date', sub: true },
          { k: 'declared', label: 'Déclaré le', type: 'date' },
          { k: 'insurer', label: 'Assureur', type: 'text', sub: true },
          { k: 'claimNo', label: 'N° de dossier', type: 'text', private: true },
          { k: 'estimate', label: 'Montant estimé (€)', type: 'number', money: true },
          { k: 'paid', label: 'Montant indemnisé (€)', type: 'number', money: true }
        ]
      },
      flotte: {
        space: 'it', label: 'Matériel', full: 'Parc matériel', icon: '💻', color: '#E11D74',
        desc: 'Les ordinateurs, écrans et téléphones, achetés ou loués.',
        statuses: ['À commander', 'Commandé', 'Livré', 'En stock', 'Attribué', 'En réparation', 'À restituer', 'Bloqué'], done: ['Attribué', 'En stock'], closed: [],
        catKey: 'catFlotte', collab: 'Collaborateur (optionnel)', urgency: false, addAnother: true, recurring: true,
        ph: ['Ex : MacBook Pro M3, Écran 27", iPhone…', 'Ex : État, accessoires fournis…'],
        modeKey: 'mode',
        fields: [
          { k: 'mode', label: 'Acquisition', type: 'select', options: ['Achat', 'Location'], def: 'Achat', sub: true, wide: true },
          { k: 'serial', label: 'N° de série', type: 'text' },
          { k: 'condition', label: 'État', type: 'select', options: ['', 'Neuf', 'Bon', 'Usé', 'À réparer', 'Hors service'], sub: true },
          { k: 'purchaseDate', label: 'Date d’achat', labels: { Location: 'Début de location' }, type: 'date' },
          { k: 'warrantyEnd', label: 'Fin de garantie', type: 'date', only: 'Achat' },
          { k: 'lifeMonths', label: 'Durée d’utilisation prévue (mois)', type: 'number', def: 48, only: 'Achat' },
          { k: 'replaceCost', label: 'Coût de remplacement estimé (€)', type: 'number', money: true, only: 'Achat' },
          { k: 'lessor', label: 'Loueur', type: 'text', only: 'Location', sub: true },
          { k: 'contractNo', label: 'N° de contrat', type: 'text', only: 'Location', private: true },
          { k: 'leaseEnd', label: 'Fin de location', type: 'date', only: 'Location' },
          { k: 'endOption', label: 'En fin de location', type: 'select', options: ['', 'Restituer', 'Racheter', 'Prolonger'], only: 'Location' }
        ]
      },
      licences: {
        space: 'it', label: 'Licences', full: 'Licences logicielles', icon: '🔑', color: '#7C3AED',
        desc: 'Les abonnements logiciels, leurs sièges et leurs renouvellements.',
        statuses: ['À commander / À créer', 'Actif / Attribué', 'À renouveler', 'Bloqué', 'Résilié'], done: ['Actif / Attribué', 'Attribué'], closed: ['Résilié'],
        catKey: 'catLicences', collab: 'Collaborateur (optionnel)', recurring: true, notice: true, addAnother: true, defaultStatus: 'Actif / Attribué',
        ph: ['Ex : Google Workspace, Slack, Adobe, WeTransfer…', 'Ex : Formule, administrateur…'],
        fields: [
          { k: 'seatsBought', label: 'Sièges achetés', type: 'number' },
          { k: 'seatsUsed', label: 'Sièges utilisés', type: 'number' }
        ]
      },
      stock_espaces: {
        space: 'stockage', label: 'Espaces', full: 'Espaces de stockage', icon: '🏬', color: '#475569',
        statuses: ['Actif', 'En cours de libération', 'Libéré'], done: ['Actif'], closed: ['Libéré'],
        cats: ['Box / self-stockage', 'Entrepôt', 'Réserve / cave', 'Garde-meuble', 'Autre'], recurring: true, notice: true, add: 'Ajouter un espace',
        desc: 'Les espaces de stockage hors des bureaux et leur occupation.',
        ph: ['Ex : Box Shurgard Ivry n°214', 'Ex : Horaires d’accès, contact du site…'],
        fields: [
          { k: 'address', label: 'Adresse', type: 'text', sub: true },
          { k: 'surface', label: 'Surface (m²)', type: 'number' },
          { k: 'occupancy', label: 'Taux d’occupation (%)', type: 'number' },
          { k: 'access', label: 'Accès (sans code)', type: 'text', ph: 'Badge chez l’OM, code changé le…', private: true },
          { k: 'due', label: 'Fin de contrat / échéance', type: 'date' }
        ]
      },
      stock_inventaire: {
        space: 'stockage', label: 'Inventaire', full: 'Inventaire des stockages', icon: '🗃️', color: '#64748B',
        statuses: ['En stock', 'Réservé', 'À trier', 'Sorti'], done: ['En stock'], closed: ['Sorti'],
        cats: ['Mobilier', 'Matériel IT', 'Événementiel', 'Archives', 'PLV & goodies', 'Autre'], budget: false, stock: { qty: 'qty' }, add: 'Ajouter un article', addAnother: true,
        desc: 'Ce qui est stocké, où et en quelle quantité.',
        ph: ['Ex : Kakemonos salon', 'Ex : État, dimensions…'],
        fields: [
          { k: 'space', label: 'Espace', type: 'ref', ref: 'stock_espaces', sub: true },
          { k: 'spot', label: 'Emplacement', type: 'text', ph: 'Allée B, étagère 3', sub: true },
          { k: 'qty', label: 'Quantité', type: 'number' },
          { k: 'ref', label: 'Référence / n° d’étiquette', type: 'text' },
          { k: 'team', label: 'Équipe concernée', type: 'text', sub: true }
        ]
      },
      stock_mouvements: {
        space: 'stockage', label: 'Mouvements', full: 'Entrées, sorties & transferts', icon: '🚚', color: '#334155',
        statuses: ['Planifié', 'En cours', 'Fait', 'Annulé'], done: ['Fait'], closed: ['Annulé'],
        cats: ['Entrée', 'Sortie', 'Transfert entre sites', 'Tri / regroupement', 'Libération d’espace'], add: 'Planifier un mouvement',
        desc: 'Les entrées, sorties et transferts entre les espaces de stockage.',
        ph: ['Ex : Transfert mobilier Ivry → Pantin', 'Ex : Volume, contraintes d’accès…'],
        fields: [
          { k: 'date', label: 'Date', type: 'date', sub: true, date: { label: 'Mouvement', kind: 'move', high: 2, med: 7, onlyOpen: true } },
          { k: 'from', label: 'Depuis', type: 'ref', ref: 'stock_espaces', sub: true },
          { k: 'to', label: 'Vers', type: 'ref', ref: 'stock_espaces', sub: true },
          { k: 'what', label: 'Articles / volume', type: 'text' },
          { k: 'carrier', label: 'Transporteur', type: 'text' }
        ]
      },
      vehicules: {
        space: 'auto', label: 'Véhicules', full: 'Parc automobile', icon: '🚗', color: '#0891B2',
        statuses: ['En service', 'Immobilisé', 'À restituer', 'Restitué / vendu'], done: ['En service'], closed: ['Restitué / vendu'],
        cats: ['Voiture de service', 'Voiture de fonction', 'Utilitaire', 'Deux-roues', 'Autre'], collab: 'Conducteur', recurring: true, notice: true, add: 'Ajouter un véhicule',
        desc: 'Les véhicules de l’entreprise, leurs conducteurs et leurs entretiens.',
        ph: ['Ex : Peugeot 208 — service', 'Ex : Kilométrage, sinistres…'],
        fields: [
          { k: 'plate', label: 'Immatriculation', type: 'text', sub: true },
          { k: 'ct', label: 'Prochain contrôle technique', type: 'date', date: { label: 'Contrôle technique', kind: 'check', high: 14, med: 45 } },
          { k: 'service', label: 'Prochain entretien', type: 'date', date: { label: 'Entretien', kind: 'check', high: 7, med: 30 } },
          { k: 'due', label: 'Fin de leasing', type: 'date' },
          { k: 'insurance', label: 'Assurance', type: 'text' },
          { k: 'fuelCard', label: 'Carte carburant', type: 'text', private: true }
        ]
      },
      pv: {
        space: 'auto', label: 'PV & amendes', full: 'PV & amendes', icon: '🚨', color: '#9F1239',
        statuses: ['À traiter', 'Conducteur désigné', 'Payé', 'Contesté', 'Clos'], done: ['Conducteur désigné', 'Payé', 'Clos'], closed: [],
        cats: ['Excès de vitesse', 'Stationnement', 'Feu rouge', 'Autre'], collab: 'Conducteur désigné', budget: false, add: 'Ajouter un avis',
        desc: 'Les avis de contravention et la désignation du conducteur.',
        ph: ['Ex : Avis n°…', 'Ex : Lieu, circonstances…'],
        fields: [
          { k: 'notice', label: 'Date de l’avis', type: 'date', sub: true },
          { k: 'vehicle', label: 'Véhicule', type: 'ref', ref: 'vehicules', sub: true },
          { k: 'amount', label: 'Montant (€)', type: 'number', money: true }
        ]
      },
      events: {
        space: 'equipe', label: 'Événements', full: 'Événements & communication interne', icon: '🎉', color: '#F2994A',
        desc: 'Les événements internes et les communications à préparer.',
        statuses: ['Idée / Brouillon', 'En préparation', 'Devis / Validation', 'Confirmé / Planifié', 'Réalisé / Publié', 'Annulé'], done: ['Réalisé / Publié'], closed: ['Annulé'],
        catKey: 'catEvents', ph: ['Ex : Séminaire Q4, Afterwork Noël, Newsletter interne…', 'Ex : Prestataire, contraintes…']
      },
      procedures: {
        space: 'equipe', label: 'Procédures', full: 'Procédures & guide interne', icon: '📘', color: '#2563EB',
        statuses: ['Brouillon', 'Publiée', 'À revoir'], done: ['Publiée'], closed: [],
        cats: ['Services généraux', 'Matériel & IT', 'Accès & sécurité', 'Stockage', 'Achats & factures', 'Événements', 'Continuité', 'Urgence & continuité', 'Autre'], collab: 'Responsable', budget: false, add: 'Ajouter une procédure',
        desc: 'Le guide interne : chaque procédure, son responsable et sa date de revue.',
        ph: ['Ex : Commander des fournitures', 'Ex : Résumé en une phrase…'],
        fields: [
          { k: 'contact', label: 'Contact d’urgence / astreinte', type: 'text' },
        { k: 'lastDate', label: 'Dernière mise à jour', type: 'date', sub: true },
          { k: 'period', label: 'À revoir tous les (mois)', type: 'number', def: 12 }
        ]
      },
      fournisseurs: {
        space: 'contrats', label: 'Fournisseurs', full: 'Annuaire des fournisseurs', icon: '🤝', color: '#0D9488',
        statuses: ['Actif', 'En test', 'À évaluer', 'À remplacer', 'Ancien fournisseur'], done: ['Actif'], closed: ['Ancien fournisseur'], defaultStatus: 'Actif',
        cats: ['Services généraux', 'Ménage & entretien', 'Maintenance & travaux', 'IT & télécom', 'Fournitures & consommables', 'Restauration & événementiel', 'Transport & déménagement', 'Assurance & conseil', 'Autre'],
        budget: false, add: 'Ajouter un fournisseur',
        desc: 'Les coordonnées et l’évaluation de chaque fournisseur.',
        ph: ['Ex : Net’Pro', 'Ex : Points forts, réactivité, conditions négociées…'],
        fields: [
          { k: 'contactName', label: 'Contact', type: 'text', sub: true },
          { k: 'email', label: 'E-mail', type: 'text', private: true },
          { k: 'phone', label: 'Téléphone', type: 'text', private: true },
          { k: 'clientNo', label: 'N° client / de contrat', type: 'text', private: true },
          { k: 'web', label: 'Site ou espace client', type: 'text', private: true },
          { k: 'rating', label: 'Évaluation', type: 'select', options: ['', '★★★★★ Excellent', '★★★★ Bon', '★★★ Correct', '★★ Moyen', '★ Insuffisant'], sub: true },
          { k: 'review', label: 'Prochaine évaluation', type: 'date', date: { label: 'Évaluation fournisseur', kind: 'check', high: 7, med: 30, onlyOpen: false } }
        ]
      },
      notes_frais: {
        space: 'contrats', label: 'Notes de frais', full: 'Notes de frais', icon: '🧾', color: '#CA8A04',
        statuses: ['À justifier', 'Soumise', 'Validée', 'Remboursée', 'Refusée'], done: ['Remboursée'], closed: ['Refusée'], defaultStatus: 'Soumise',
        cats: ['Transport', 'Repas', 'Hébergement', 'Fournitures', 'Télécom', 'Autre'], collab: 'Salarié', noInvoice: true, add: 'Ajouter une note de frais',
        desc: 'Les notes de frais, du justificatif au remboursement.',
        ph: ['Ex : Taxi gare de Lyon — rendez-vous client', 'Ex : Motif, invités pour un repas…'],
        fields: [
          { k: 'receipt', label: 'Justificatif', type: 'select', options: ['', 'Reçu', 'Manquant'], sub: true },
          { k: 'trip', label: 'Déplacement lié', type: 'ref', ref: 'deplacements' },
          { k: 'paidOn', label: 'Remboursée le', type: 'date' }
        ]
      },
      deplacements: {
        space: 'equipe', label: 'Déplacements', full: 'Déplacements professionnels', icon: '✈️', color: '#0284C7',
        statuses: ['À organiser', 'Réservé', 'En cours', 'Terminé', 'Annulé'], done: ['Terminé'], closed: ['Annulé'], defaultStatus: 'À organiser',
        cats: ['Train', 'Avion', 'Voiture', 'Mixte', 'Autre'], collab: 'Voyageur', add: 'Organiser un déplacement',
        desc: 'Les déplacements professionnels et ce qui reste à réserver.',
        ph: ['Ex : Salon VivaTech — Paris', 'Ex : Objet, préférences, politique voyage…'],
        fields: [
          { k: 'destination', label: 'Destination', type: 'text', sub: true },
          { k: 'date', label: 'Départ', type: 'date', sub: true, date: { label: 'Départ', kind: 'event', high: 3, med: 14, onlyOpen: true } },
          { k: 'returnDate', label: 'Retour', type: 'date' },
          { k: 'transport', label: 'Transport (réf. de réservation)', type: 'text', private: true },
          { k: 'hotel', label: 'Hébergement', type: 'text', private: true },
          { k: 'booking', label: 'Réservé via', type: 'select', options: ['', 'Agence de voyage', 'Plateforme de voyage', 'En direct'] }
        ]
      },
      qvt: {
        space: 'equipe', label: 'QVT & RSE', full: 'Actions QVT & RSE', icon: '🌱', color: '#16A34A',
        statuses: ['Idée', 'Planifiée', 'En cours', 'Réalisée', 'Abandonnée'], done: ['Réalisée'], closed: ['Abandonnée'], defaultStatus: 'Idée',
        cats: ['Bien-être & santé', 'Aménagement des espaces', 'Environnement & déchets', 'Mobilité', 'Achats responsables', 'Inclusion & diversité', 'Engagement & solidarité', 'Autre'], collab: 'Porteur', add: 'Ajouter une action',
        desc: 'Les actions qualité de vie au travail et RSE, et leur suivi.',
        ph: ['Ex : Tri des biodéchets à la cafétéria', 'Ex : Contexte, retours des équipes, partenaires…'],
        fields: [
          { k: 'date', label: 'Échéance', type: 'date', sub: true, date: { label: 'Action QVT / RSE', kind: 'check', high: 7, med: 30, onlyOpen: true } },
          { k: 'kpi', label: 'Indicateur de réussite', type: 'text' },
          { k: 'result', label: 'Résultat obtenu', type: 'text' }
        ]
      }
    };

    // Exemples du formulaire, propres à chaque rubrique : [montant, remarque sur la facture, libellé du montant]
    const COST_EX = {
      _: ['150', 'montant différent du devis'],
      demandes: ['180', 'déplacement du technicien facturé en plus', 'Coût de l’intervention'],
      locaux: ['650', 'passage du 14 non effectué', 'Montant du contrat'],
      bail: ['8 500', 'indexation du loyer non appliquée', 'Loyer'],
      securite: ['320', 'deux extincteurs facturés en plus du devis', 'Coût du contrôle'],
      consommables: ['85', 'un carton manquant à la livraison', 'Montant de la commande'],
      admin: ['1 200', 'montant différent de l’échéancier', 'Montant du contrat'],
      devis: ['2 900', 'acompte de 30 % déjà versé'],
      flotte: ['1 890', 'chargeur non livré', 'Prix d’achat'],
      licences: ['12', 'trois sièges facturés en trop', 'Prix de l’abonnement'],
      stock_espaces: ['240', 'assurance du box ajoutée sans accord', 'Loyer de l’espace'],
      stock_inventaire: ['0', ''],
      stock_mouvements: ['450', 'deux heures de manutention en plus', 'Coût du transport'],
      vehicules: ['420', 'frais de remise en état contestés', 'Loyer ou coût'],
      events: ['1 800', 'cinq couverts facturés en trop', 'Coût réel'],
      notes_frais: ['38,50', 'TVA absente du reçu', 'Montant de la note'],
      deplacements: ['210', 'frais de modification du billet', 'Coût du déplacement'],
      qvt: ['300', 'livraison facturée à part', 'Coût de l’action'],
      procedures: ['0', '']
    };

    // Onglets de navigation, dans l'ordre (les rubriques ci-dessus + les vues)
    const NAV = [
      { key: 'accueil', space: 'pilotage', label: 'Synthèse', core: true },
      { key: 'calendrier', space: 'pilotage', label: 'Calendrier', core: true },
      { key: 'budgets', space: 'pilotage', label: 'Budgets', view: true },
      { key: 'demandes' }, { key: 'locaux' }, { key: 'consommables' }, { key: 'acces' }, { key: 'securite' }, { key: 'bail' },
      { key: 'checklists', space: 'equipe', label: 'Checklists', view: true }, { key: 'events' }, { key: 'deplacements' }, { key: 'qvt' }, { key: 'procedures' },
      { key: 'flotte' }, { key: 'licences' }, { key: 'renouvellement', space: 'it', label: 'Renouvellement', view: true, needs: 'flotte' },
      { key: 'admin' }, { key: 'devis' }, { key: 'fournisseurs' }, { key: 'factures', space: 'contrats', label: 'Factures', view: true }, { key: 'notes_frais' }, { key: 'sinistres' },
      { key: 'stock_espaces' }, { key: 'stock_inventaire' }, { key: 'stock_mouvements' },
      { key: 'vehicules' }, { key: 'pv' }
    ].map(n => TYPES[n.key] ? { ...n, space: TYPES[n.key].space, label: TYPES[n.key].label, type: true } : n);

    const MODULE_HELP = {
      budgets: 'Familles, dépensé / engagé / prévu, coûts par site',
      factures: 'Factures à récupérer, contrôler et transmettre',
      renouvellement: 'Plan de renouvellement du matériel et budget associé',
      checklists: 'Onboarding, offboarding, déménagement…'
    };

    function typeDef(type) { return TYPES[type] || {}; }
    function catKeyOf(type) { return typeDef(type).catKey || ('cat_' + type); }
    function catsOf(type) { return state.config[catKeyOf(type)] || typeDef(type).cats || ['Autre']; }
    function moduleOn(key) {
      const n = NAV.find(x => x.key === key);
      if (!n) return key === 'parametres';
      if (n.core) return true;
      if (n.needs && !moduleOn(n.needs)) return false;
      return (state.config.modules || {})[key] !== false;
    }
    function readerAllows(key) {
      if (!IS_READER) return true;
      const opts = (SNAPSHOT && SNAPSHOT.options) || {};
      if (key === 'accueil' || key === 'calendrier') return true;
      if (key === 'budgets' || key === 'factures') return !!opts.costs;
      if (key === 'checklists') return !!opts.checklists;
      if (key === 'renouvellement') return readerSections().includes('flotte');
      if (key === 'parametres') return false;
      return readerSections().includes(key);
    }
    function tabVisible(key) { return moduleOn(key) && readerAllows(key); }

    let siteFilter = store.get('office_ops_site') || '';
    function sitesList() { return Array.isArray(state.config.sites) ? state.config.sites : []; }
    function setSiteFilter(v) {
      siteFilter = v;
      store.set('office_ops_site', v);
      renderAll();
    }
    // Fiches visibles : modules actifs + filtre de site (une fiche sans site vaut pour tout le groupe)
    function visibleItems() {
      const sites = sitesList();
      const sf = sites.includes(siteFilter) ? siteFilter : '';
      return state.items.filter(i => TYPES[i.type] && moduleOn(i.type) && (!sf || !i.site || i.site === sf));
    }

    function addMonthsStr(dateStr, months) {
      const d = parseDateStr(dateStr);
      d.setMonth(d.getMonth() + (parseInt(months, 10) || 0));
      return toDateStr(d);
    }
    function addDaysStr(dateStr, days) {
      const d = parseDateStr(dateStr);
      d.setDate(d.getDate() + days);
      return toDateStr(d);
    }
    function xv(i, k) { return (i.x || {})[k]; }

    // Dates à surveiller propres à chaque rubrique : [{ date, label, kind, high, med }]
    function moduleDates(i) {
      const out = [];
      const def = typeDef(i.type);
      if (isItemClosed(i)) return out;
      (def.fields || []).forEach(f => {
        const v = xv(i, f.k);
        if (f.date && v && !(f.date.onlyOpen && isItemDone(i))) out.push({ date: v, ...f.date });
      });
      if (i.type === 'securite' || i.type === 'procedures') {
        const next = xv(i, 'nextDate') || (xv(i, 'lastDate') && xv(i, 'period') ? addMonthsStr(xv(i, 'lastDate'), xv(i, 'period')) : null);
        if (next) out.push({ date: next, label: i.type === 'securite' ? 'Contrôle' : 'Revue', kind: 'check', high: 7, med: 45 });
      }
      if (i.type === 'flotte') {
        const r = renewalDate(i);
        if (r) out.push({ date: r, label: 'Renouvellement', kind: 'renew', high: 30, med: 90 });
      }
      if (i.type === 'sinistres' && i.status === 'À déclarer' && xv(i, 'eventDate')) {
        out.push({ date: addDaysStr(xv(i, 'eventDate'), /vol/i.test(i.category || '') ? 2 : 7), label: 'Déclarer', kind: 'check', high: 30, med: 30 });
      }
      if (i.type === 'pv' && i.status === 'À traiter' && xv(i, 'notice')) {
        out.push({ date: addDaysStr(xv(i, 'notice'), 45), label: 'Désigner le conducteur', kind: 'check', high: 10, med: 45 });
      }
      return out;
    }

    function moduleDeadline(i) {
      let best = null;
      const rank = { high: 0, med: 1 };
      moduleDates(i).forEach(e => {
        const d = daysUntil(e.date);
        let level = null, text = '';
        if (d < 0) { level = 'high'; text = `${e.label} en retard (${-d} j)`; }
        else if (d <= e.high) { level = 'high'; text = d === 0 ? `${e.label} aujourd'hui` : `${e.label} : ${d} j`; }
        else if (d <= e.med) { level = 'med'; text = `${e.label} : ${d} j`; }
        if (!level) return;
        const cand = { level, text, ref: e.date };
        if (!best || rank[level] < rank[best.level] || (rank[level] === rank[best.level] && e.date < best.ref)) best = cand;
      });
      return best;
    }

    function renewalDate(i) {
      if (i.type !== 'flotte') return null;
      const mode = xv(i, 'mode');
      if (mode === 'Location') return xv(i, 'leaseEnd') || null;
      if (mode !== 'Achat' && xv(i, 'leaseEnd')) return xv(i, 'leaseEnd');
      if (xv(i, 'purchaseDate')) return addMonthsStr(xv(i, 'purchaseDate'), xv(i, 'lifeMonths') || 48);
      return null;
    }

    // Alertes propres aux rubriques (hors dates) : { level, text } ou null
    function moduleAlert(i) {
      if (i.type === 'notes_frais') {
        if (i.status === 'À justifier' || (xv(i, 'receipt') === 'Manquant' && !isItemClosed(i) && i.status !== 'Remboursée')) return { level: 'med', text: 'Justificatif manquant' };
        if (i.status === 'Validée' && i.statusChangedAt && daysSince(i.statusChangedAt) >= 14) return { level: 'med', text: `À rembourser (validée il y a ${daysSince(i.statusChangedAt)} j)` };
      }
      if (i.type === 'deplacements' && i.status === 'À organiser' && xv(i, 'date')) {
        const d = daysUntil(xv(i, 'date'));
        if (d >= 0 && d <= 14) return { level: d <= 3 ? 'high' : 'med', text: `À réserver : départ dans ${d} j` };
      }
      if (i.type === 'fournisseurs' && i.status === 'À remplacer') return { level: 'med', text: 'Fournisseur à remplacer' };
      if (i.type === 'securite' && i.status === 'Non conforme') return { level: 'high', text: 'Non conforme' };
      if (i.type === 'securite' && i.status === 'Réserves à lever') return { level: 'med', text: 'Réserves à lever' };
      if (i.type === 'acces') {
        if (i.status === 'Perdu') return { level: 'high', text: 'Perdu : à désactiver' };
        if (i.status === 'À restituer') return { level: 'med', text: 'À récupérer' };
        if (i.status === 'Actif' && i.collab) { const a = leaveAlert(i, 'Départ en cours : à récupérer', d => d ? 'À récupérer avant le ' + d : 'Départ passé : à récupérer'); if (a) return a; }
      }
      if (i.type === 'flotte' && ['Attribué', 'En réparation', 'Livré'].includes(i.status) && i.collab) { const a = leaveAlert(i, 'Départ en cours : à récupérer', d => d ? 'À récupérer avant le ' + d : 'Départ passé : à récupérer'); if (a) return a; }
      if (i.type === 'licences' && i.status === 'Actif / Attribué' && i.collab) { const a = leaveAlert(i, 'Départ en cours : licence à retirer', d => d ? 'Licence à couper le ' + d : 'Départ passé : licence à couper'); if (a) return a; }
      if (i.type === 'vehicules' && i.status === 'En service' && i.collab) { const a = leaveAlert(i, 'Départ en cours : véhicule à récupérer', d => d ? 'Véhicule à récupérer avant le ' + d : 'Départ passé : véhicule à récupérer'); if (a) return a; }
      const st = typeDef(i.type).stock;
      if (st && st.min) {
        const q = parseFloat(xv(i, st.qty)), m = parseFloat(xv(i, st.min));
        if (!isNaN(q) && !isNaN(m) && q <= m && i.status !== 'Commandé') return { level: 'med', text: 'À recommander' };
      }
      return null;
    }

    // Mode hébergé (page claude.ai) : données en ligne pour le propriétaire, vue lecteur en direct pour les autres
    let HOSTED = false;
    const remote = { db: null, user: null, owner: false, ready: false, privPath: null, legacyShareCleared: false, downloads: null };

    // ---------- Petites briques d'interface ----------
    function toast(msg, ms = 2600) {
      const wrap = document.getElementById('toastWrap');
      const t = document.createElement('div');
      t.className = 'toast';
      t.textContent = msg;
      wrap.appendChild(t);
      setTimeout(() => t.remove(), ms);
    }

    function askConfirm(message, { title = 'Confirmer', okLabel = 'Confirmer', danger = true } = {}) {
      return new Promise(resolve => {
        const m = document.getElementById('confirmModal');
        document.getElementById('confirmTitle').textContent = title;
        document.getElementById('confirmText').textContent = message;
        const ok = document.getElementById('confirmOk');
        const cancel = document.getElementById('confirmCancel');
        ok.textContent = okLabel;
        ok.style.background = danger ? 'var(--danger)' : '';
        const done = (v) => { m.classList.remove('open'); ok.onclick = null; cancel.onclick = null; resolve(v); };
        ok.onclick = () => done(true);
        cancel.onclick = () => done(false);
        m.classList.add('open');
        ok.focus();
      });
    }

    async function saveFile(filename, data, mime) {
      if (HOSTED) {
        if (!remote.downloads) { toast("Le téléchargement n'est pas disponible ici."); return false; }
        try {
          await remote.downloads.save({ filename, data });
          return true;
        } catch (e) {
          if (!e || e.code !== 'declined') toast("Le téléchargement n'a pas abouti.");
          return false;
        }
      }
      const blob = new Blob([data], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    }

    function setSync(text, isErr = false) {
      const el = document.getElementById('syncPill');
      el.textContent = text;
      el.classList.toggle('on', !!text);
      el.classList.toggle('err', isErr);
    }

    function setBanner(text) {
      document.getElementById('readonlyBanner').textContent = text;
    }

    // ---------- Dates ----------
    function toDateStr(d) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    function parseDateStr(str) {
      const [y, m, d] = str.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    function dueOf(i) {
      if (i.type === 'admin') return i.dueDate;
      if (i.type === 'licences') return i.licDueDate;
      return (TYPES[i.type] && TYPES[i.type].notice && i.x && i.x.due) || null;
    }
    // Date limite pour résilier = échéance − préavis (sauf contrat à terme fixe)
    function noticeDeadline(i) {
      const due = dueOf(i);
      const renewal = i.type === 'admin' ? i.renewalType : i.licRenewalType;
      const n = parseInt(i.noticeValue, 10);
      if (!due || !n || renewal === 'Terme fixe') return null;
      const d = parseDateStr(due);
      if (i.noticeUnit === 'jours') d.setDate(d.getDate() - n);
      else d.setMonth(d.getMonth() - n);
      return toDateStr(d);
    }
    // Alerte d'échéance d'un contrat / d'une licence : { level, text, ref }
    function deadlineInfo(i) {
      const a = contractDeadline(i), b = moduleDeadline(i);
      if (!a) return b;
      if (!b) return a;
      const r = { high: 0, med: 1 };
      return r[a.level] < r[b.level] ? a : r[b.level] < r[a.level] ? b : (a.ref <= b.ref ? a : b);
    }
    function contractDeadline(i) {
      if (isItemClosed(i)) return null;
      const due = dueOf(i);
      if (!due) return null;
      const dD = daysUntil(due);
      const nd = noticeDeadline(i);
      if (nd) {
        const dN = daysUntil(nd);
        if (dN >= 0) {
          if (dN > 90) return null;
          return { level: dN <= 30 ? 'high' : 'med', text: dN === 0 ? "Préavis : aujourd'hui" : `Préavis : ${dN}j`, ref: nd };
        }
        if (dD >= 0) return { level: 'med', text: 'Préavis dépassé', ref: due };
      }
      if (dD > 90) return null;
      if (dD <= 30) return { level: 'high', text: dD < 0 ? `Échu (${-dD}j)` : dD === 0 ? "Échéance aujourd'hui" : `Échéance : ${dD}j`, ref: due };
      return { level: 'med', text: `Échéance : ${dD}j`, ref: due };
    }
    let modalTasks = [];
    let modalLinks = [];
    let draggedItemId = null;
    let adminFilter = 'all';
    let eventsFilter = 'all';

    function periodKey(rec) {
      const d = new Date();
      if (rec === 'weekly') {
        const x = new Date(d);
        x.setHours(0, 0, 0, 0);
        x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
        return 'W' + x.toDateString();
      }
      if (rec === 'monthly') return 'M' + d.getFullYear() + '-' + d.getMonth();
      return 'once';
    }

    function isTaskDone(t) {
      if (!t.done) return false;
      if (!t.recurrence || t.recurrence === 'once') return true;
      return !!t.doneAt && periodKey(t.recurrence) === t.donePeriod;
    }

    // Sauvegarde automatique : garde les 3 derniers backups
    const BACKUP_KEY_PREFIX = 'office_ops_backup_';
    const MAX_BACKUPS = 3;
    let lastBackupAt = 0;
    const BACKUP_INTERVAL = 5 * 60 * 1000; // 5 minutes

    function createBackup() {
      if (IS_READER || IS_DEMO) return;
      const now = Date.now();
      const backupKey = BACKUP_KEY_PREFIX + now;
      try {
        store.set(backupKey, JSON.stringify(state));
        lastBackupAt = now;
        // Nettoie les vieux backups
        const keys = Object.keys(localStorage).filter(k => k.startsWith(BACKUP_KEY_PREFIX)).sort();
        while (keys.length > MAX_BACKUPS) {
          const oldKey = keys.shift();
          store.remove(oldKey);
        }
      } catch (e) { /* ignore */ }
    }

    function listBackups() {
      const keys = Object.keys(localStorage).filter(k => k.startsWith(BACKUP_KEY_PREFIX)).sort().reverse();
      return keys.map(k => ({
        key: k,
        date: new Date(parseInt(k.replace(BACKUP_KEY_PREFIX, ''))),
        data: JSON.parse(store.get(k) || '{}')
      }));
    }

    function restoreBackup(backupKey) {
      if (IS_READER) return;
      const data = store.get(backupKey);
      if (!data) { toast('Backup introuvable'); return; }
      try {
        const parsed = JSON.parse(data);
        state = normalizeState(parsed);
        saveState('Restauration d\'un backup', { noCount: true });
        toast('Backup restauré');
      } catch (e) { toast('Backup invalide'); }
    }

    function saveState(logMessage, opts = {}) {
      if (IS_READER) { renderAll(); return; }
      state.logs = []; // pas d'historique conservé
      state.items.forEach(migrateItem);
      if (!opts.noCount && !remote.owner) state.meta = { ...(state.meta || {}), changes: ((state.meta && state.meta.changes) || 0) + 1 };
      // Backup automatique toutes les 5 minutes
      if (Date.now() - lastBackupAt > BACKUP_INTERVAL) createBackup();
      store.set(STORAGE_KEY, JSON.stringify(state));
      if (HOSTED && remote.owner && remote.ready) queueRemoteSave();
      autoQueue();
      renderAll();
    }

    function formatLogDate(l) {
      if (!l.at) return l.date || '';
      const d = new Date(l.at);
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      if (d.toDateString() === today.toDateString()) return `Aujourd'hui, ${time}`;
      if (d.toDateString() === yesterday.toDateString()) return `Hier, ${time}`;
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ', ' + time;
    }

    // Role & Theme Toggles
    document.getElementById('toggleRoleBtn').addEventListener('click', (e) => {
      if (IS_READER) return;
      if (HOSTED && remote.owner && !remote.ready) return;
      isReadonly = !isReadonly;
      document.body.classList.toggle('is-readonly', isReadonly);
      setBanner('Aperçu de la vue lecteur — les modifications sont désactivées.');
      e.target.textContent = isReadonly ? 'Vue : Lecteur (aperçu)' : 'Vue : Édition';
      renderAll();
    });

    document.getElementById('toggleThemeBtn').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme')
        || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      store.set('office_ops_theme', next);
    });

    function formatDateFr(dateStr) {
      if (!dateStr) return '';
      const d = new Date(dateStr + 'T12:00:00');
      return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    }

    // Render Functions
    function applyColors() {
      const c = state.config.colors || { accent: '#190bd5', accent2: '#190bd5', accent3: '#190bd5' };
      const root = document.documentElement.style;
      root.setProperty('--accent', c.accent);
      root.setProperty('--accent-2', c.accent2);
      root.setProperty('--accent-3', c.accent3);
      const hero = document.querySelector('.hero');
      if (hero) {
        hero.style.backgroundColor = '#16111d';
        hero.style.backgroundImage = `linear-gradient(125deg, #16111d 0%, ${c.accent3}55 42%, ${c.accent2}cc 72%, ${c.accent} 100%)`;
      }
    }

    function resetColors() {
      state.config.colors = { accent: '#190bd5', accent2: '#190bd5', accent3: '#190bd5' };
      document.getElementById('cfgColor1').value = state.config.colors.accent;
      document.getElementById('cfgColor2').value = state.config.colors.accent2;
      document.getElementById('cfgColor3').value = state.config.colors.accent3;
      applyColors();
    }

    function readerSections() {
      return (SNAPSHOT && SNAPSHOT.options && SNAPSHOT.options.sections) || Object.keys(TYPES);
    }

    function applyReaderLayout() {
      if (!IS_READER) return;
      const opts = SNAPSHOT.options || {};
      const sections = readerSections();
      const when = SNAPSHOT.generatedAt ? new Date(SNAPSHOT.generatedAt) : null;
      const whenStr = when ? when.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + ' à ' + when.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      setBanner(SNAPSHOT.live
        ? `Vue lecteur · en direct${whenStr ? ' · dernière mise à jour le ' + whenStr : ''}`
        : `Vue lecteur · lecture seule${whenStr ? ' · instantané du ' + whenStr : ''}`);
      document.getElementById('heroBadge').textContent = whenStr ? `Mis à jour le ${whenStr}` : 'Vue lecteur';
    }

    function renderAll() {
      applyColors();
      renderDemoBanner();
      renderDemoSettings();
      applyReaderLayout();
      renderHeroBrief();
      renderPeopleSuggestions();
      renderSupplierNames();
      renderPaymentsCard();
      document.title = state.config.title || defaultData.config.title;

      renderHeroRail();
      renderKPIs();
      renderUrgent();
      renderFocus();
      renderWaiting();
      renderNotices();
      renderCalendar();
      renderHorizon();
      renderViewToggles();
      Object.keys(TYPES).forEach(t => { if (moduleOn(t)) renderListOrKanban(t, t + 'List'); });
      renderDemandesStats();
      renderInvoices();
      renderBudgetCard();
      renderMonthCard();
      renderBudgetTable();
      renderSiteCosts();
      renderRenewal();
      renderLicenceSummary();
      renderAccesAlerts();
      renderOutsideBudget();
      renderChecklistsSummary();
      renderCsvSelect();
      renderChecklists();
      renderNav();
    }


    function getStatuses(type) {
      return typeDef(type).statuses || state.config.statuses;
    }

    // doneStatuses = « traité » ; closedStatuses = sorti du périmètre (exclu des alertes et des budgets)
    const POLES = Object.entries(TYPES).map(([type, d]) => ({ type, label: `${d.icon} ${d.full}`, color: d.color, doneStatuses: d.done || [], closedStatuses: d.closed || [] }));

    function isItemClosed(i) {
      const pole = POLES.find(p => p.type === i.type);
      return pole ? pole.closedStatuses.includes(i.status) : false;
    }

    function polePct(p) {
      const list = state.items.filter(i => i.type === p.type && !p.closedStatuses.includes(i.status));
      if (!list.length) return null;
      const ok = list.filter(i => p.doneStatuses.includes(i.status)).length;
      return Math.round((ok / list.length) * 100);
    }

    // =====================================================================
    // Budgets : dépensé / engagé / prévu par famille, sur l'exercice en cours
    // =====================================================================
    const BUDGET_COLORS = ['#10B981', '#F2994A', '#E11D74', '#1E8FD0', '#7C3AED', '#0EA5E9', '#EAB308', '#64748B'];
    const SPENT_STATUSES = ['Livré', 'Facturé', 'Attribué', 'En stock', 'Réalisé / Publié', 'Contrat actif', 'Actif / Attribué', 'Résolue', 'À restituer', 'Terminé', 'Remboursée', 'Réalisée'];
    const ENGAGED_STATUSES = ['Commandé', 'Confirmé / Planifié', 'Intervention prévue', 'À renouveler', 'À relancer', 'Bloqué', 'En réparation', 'En cours', 'En attente prestataire', 'Nouvelle', 'Réservé', 'Validée', 'Planifiée'];
    const INVOICE_IN = ['Reçue', 'Contrôlée – conforme', 'Contrôlée – écart', 'Transmise à la compta', 'Payée'];
    const MONTH_MS = 864e5 * 30.4375;

    const CUR_SYM = { EUR: '€', USD: '$', GBP: '£' };
    const CUR_NAME = { EUR: 'euros', USD: 'dollars', GBP: 'livres sterling' };
    function mainCur() { return CUR_SYM[state.config.currency] ? state.config.currency : 'EUR'; }
    function mainSym() { return CUR_SYM[mainCur()]; }
    function itemCur(i) { return CUR_SYM[i && i.currency] ? i.currency : mainCur(); }
    function inMainCur(i) { return itemCur(i) === mainCur(); }
    function fmtMoney(n, cur, max = 0) { return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: max }) + ' ' + CUR_SYM[cur || mainCur()]; }
    function fmtEur(n) {
      return Math.round(n).toLocaleString('fr-FR') + ' ' + mainSym();
    }

    function fiscalPeriod() {
      const m = Math.min(12, Math.max(1, parseInt(state.config.fiscalStartMonth, 10) || 1)) - 1;
      const now = new Date();
      const y = now.getMonth() < m ? now.getFullYear() - 1 : now.getFullYear();
      const start = new Date(y, m, 1);
      const end = new Date(y + 1, m, 1);
      const label = m === 0 ? String(y)
        : `${start.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })} → ${new Date(y + 1, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}`;
      const elapsed = Math.min(1, Math.max(0, (now - start) / (end - start)));
      return { start, end, label, elapsed };
    }

    // Rythme des coûts récurrents : une échéance tous les 1, 3 ou 12 mois à partir de la date de début
    const PERIOD_STEP = { 'Mensuel': 1, 'Trimestriel': 3, 'Annuel': 12 };
    const PERIOD_WORD = { 'Mensuel': 'par mois', 'Trimestriel': 'par trimestre', 'Annuel': 'par an' };
    const NOT_YET = ['À signer / En cours', 'À commander / À créer', 'Devis'];

    function isRecurring(i) {
      return !!typeDef(i.type).recurring && !!PERIOD_STEP[i.costPeriod] && (parseFloat(i.cost) || 0) > 0;
    }

    function monthlyEquiv(i) {
      return isRecurring(i) ? parseFloat(i.cost) / PERIOD_STEP[i.costPeriod] : 0;
    }

    function addMonthsDate(d, k) {
      const y = d.getFullYear(), m = d.getMonth() + k;
      const last = new Date(y, m + 1, 0).getDate();
      return new Date(y, m, Math.min(d.getDate(), last));
    }

    // Dates d'échéance d'un coût récurrent comprises dans [from, to)
    function recurringPayments(i, from, to) {
      const step = PERIOD_STEP[i.costPeriod];
      if (!step) return [];
      let start;
      if (i.expenseDate) start = parseDateStr(i.expenseDate);
      else { const fs = fiscalPeriod().start; start = new Date(fs.getFullYear() - 10, fs.getMonth(), 1); }
      let end = to;
      if (isItemClosed(i)) { const e = i.statusChangedAt ? new Date(i.statusChangedAt) : from; if (e < end) end = e; }
      const out = [];
      let k = 0;
      if (start < from) {
        const months = (from.getFullYear() - start.getFullYear()) * 12 + from.getMonth() - start.getMonth();
        k = Math.max(0, Math.floor(months / step) - 1);
      }
      for (let guard = 0; guard < 500; guard++, k++) {
        const d = addMonthsDate(start, k * step);
        if (d >= end) break;
        if (d >= from) out.push(d);
      }
      return out;
    }

    // Montant d'une fiche sur une période, réparti en dépensé / engagé / prévu
    function itemBudget(i, P) {
      const r = { spent: 0, engaged: 0, planned: 0 };
      if (!inMainCur(i)) return r;
      if (isRecurring(i)) {
        const c = parseFloat(i.cost);
        const pays = recurringPayments(i, P.start, P.end);
        if (!pays.length) return r;
        if (NOT_YET.includes(i.status)) { r.planned = pays.length * c; return r; }
        const now = new Date();
        pays.forEach(d => { if (d <= now) r.spent += c; else r.engaged += c; });
        return r;
      }
      if (isItemClosed(i) || typeDef(i.type).budget === false) return r;
      let amount = parseFloat(i.cost) || 0;
      if (!amount && i.type === 'events') amount = parseFloat(i.eventBudget) || 0;
      if (!amount) return r;
      const date = i.type === 'events' ? (i.eventDate || i.expenseDate) : (xv(i, 'date') || i.expenseDate || (i.createdAt ? toDateStr(new Date(i.createdAt)) : ''));
      if (date) {
        const d = parseDateStr(date);
        if (d < P.start || d >= P.end) return r;
      }
      if (INVOICE_IN.includes(i.invoiceStatus) || SPENT_STATUSES.includes(i.status)) r.spent = amount;
      else if (ENGAGED_STATUSES.includes(i.status)) r.engaged = amount;
      else r.planned = amount;
      return r;
    }

    function budgetLines() {
      return Array.isArray(state.config.budgets) ? state.config.budgets : [];
    }

    function budgetLineFor(i) {
      const lines = budgetLines();
      if (i.budgetLine) { const l = lines.find(x => x.id === i.budgetLine); if (l) return l; }
      const specific = lines.find(l => (l.types || []).includes(i.type) && (l.categories || []).length && l.categories.includes(i.category));
      if (specific) return specific;
      return lines.find(l => (l.types || []).includes(i.type) && !(l.categories || []).length) || null;
    }

    // ---------- Rythme d'une famille : mensuel régulier, trimestriel ou échéancier ----------
    const RHYTHMS = { month: 'Mensuel régulier', quarter: 'Trimestriel', custom: 'Échéancier mois par mois' };
    function lineRhythm(l) { return RHYTHMS[l && l.rhythm] ? l.rhythm : 'month'; }
    function num(v) { const n = parseFloat(v); return isNaN(n) ? 0 : n; }
    function lineQuarters(l) {
      const q = Array.isArray(l.quarters) && l.quarters.length === 4 ? l.quarters.map(num) : null;
      return q || [0, 1, 2, 3].map(() => num(l.amount) / 4);
    }
    function lineMonths(l) {
      const m = Array.isArray(l.months) ? l.months.map(num) : [];
      while (m.length < 12) m.push(0);
      return m.slice(0, 12);
    }
    function lineAnnual(l) {
      const r = lineRhythm(l);
      if (r === 'quarter') return lineQuarters(l).reduce((t, v) => t + v, 0);
      if (r === 'custom') return lineMonths(l).reduce((t, v) => t + v, 0);
      return num(l.amount);
    }
    // Prévu de chacun des 12 mois de l'exercice (le trimestriel est réparti par tiers pour l'affichage)
    function linePlanMonths(l) {
      const r = lineRhythm(l);
      if (r === 'quarter') { const q = lineQuarters(l); return Array.from({ length: 12 }, (_, k) => q[Math.floor(k / 3)] / 3); }
      if (r === 'custom') return lineMonths(l);
      return Array.from({ length: 12 }, () => num(l.amount) / 12);
    }
    function fiscalStartIdx() { return Math.min(12, Math.max(1, parseInt(state.config.fiscalStartMonth, 10) || 1)) - 1; }
    function fiscalIndex(ym) { return ((Number(ym.slice(5, 7)) - 1 - fiscalStartIdx()) % 12 + 12) % 12; }
    function fiscalMonths(P = fiscalPeriod()) { const s = ymOf(P.start); return Array.from({ length: 12 }, (_, k) => ymShift(s, k)); }
    function shortMonth(ym) { return ymRange(ym).start.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''); }
    function quarterLabel(q, P = fiscalPeriod()) { const ms = fiscalMonths(P); return `${shortMonth(ms[q * 3])} → ${shortMonth(ms[q * 3 + 2])}`; }
    // Part du prévu annuel qui devrait être consommée à ce jour (sert de repère de rythme)
    function plannedToDate(l, P = fiscalPeriod()) {
      const plan = linePlanMonths(l), now = new Date();
      return fiscalMonths(P).reduce((t, ym, k) => {
        const R = ymRange(ym);
        if (now >= R.end) return t + plan[k];
        if (now > R.start) return t + plan[k] * (now - R.start) / (R.end - R.start);
        return t;
      }, 0);
    }

    function computeBudgets() {
      const P = fiscalPeriod();
      const rows = budgetLines().map((l, k) => ({ line: l, color: BUDGET_COLORS[k % BUDGET_COLORS.length], spent: 0, engaged: 0, planned: 0, count: 0 }));
      const outside = { line: { id: '_none', name: 'Hors famille', amount: 0 }, color: '#94A3B8', spent: 0, engaged: 0, planned: 0, count: 0 };
      visibleItems().forEach(i => {
        const a = itemBudget(i, P);
        if (!a.spent && !a.engaged && !a.planned) return;
        const l = budgetLineFor(i);
        const row = (l && rows.find(r => r.line.id === l.id)) || outside;
        row.spent += a.spent; row.engaged += a.engaged; row.planned += a.planned; row.count++;
      });
      for (let k = rows.length - 1; k >= 0; k--) {
        const r = rows[k];
        if (!lineAnnual(r.line) && !r.count && (r.line.types || []).length && (r.line.types || []).every(t => !moduleOn(t))) rows.splice(k, 1);
      }
      if (outside.count) rows.push(outside);
      rows.forEach(r => {
        const amount = r.line.id === '_none' ? 0 : lineAnnual(r.line);
        const used = r.spent + r.engaged;
        r.amount = amount;
        r.rest = amount - used;
        r.pace = amount ? Math.min(1, plannedToDate(r.line, P) / amount) : P.elapsed;
        const paceTxt = lineRhythm(r.line) === 'month' ? `${Math.round(P.elapsed * 100)} % de l'exercice écoulé` : `${Math.round(r.pace * 100)} % prévu à ce jour`;
        if (!amount) { r.level = r.line.id === '_none' ? 'med' : 'neutral'; r.verdict = r.line.id === '_none' ? 'Aucune famille ne couvre ces fiches : voir « Fiches hors famille » plus bas' : 'Montant à renseigner'; }
        else if (used > amount) { r.level = 'high'; r.verdict = `Dépassé de ${fmtEur(used - amount)}`; }
        else if (used + r.planned > amount) { r.level = 'med'; r.verdict = `Juste : les dépenses prévues dépasseraient de ${fmtEur(used + r.planned - amount)}`; }
        else if (used / amount > r.pace + 0.1) { r.level = 'med'; r.verdict = `Rythme rapide : ${Math.round(used / amount * 100)} % consommé, ${paceTxt}`; }
        else { r.level = 'low'; r.verdict = `Dans les clous : ${Math.round(used / amount * 100)} % consommé, ${paceTxt}`; }
      });
      return { P, rows };
    }

    function showBudgets() {
      return !IS_READER || !!(SNAPSHOT && SNAPSHOT.options && SNAPSHOT.options.costs);
    }

    function barSegments(r, scale) {
      const pct = v => Math.max(0, Math.min(100, v / scale * 100));
      return `<i style="width:${pct(r.spent)}%; background:${r.color};"></i><i style="width:${pct(r.engaged)}%; background:${r.color}; opacity:0.45;"></i><i class="planned" style="width:${pct(r.planned)}%;"></i>`;
    }

    function renderBudgetCard() {
      const card = document.getElementById('budgetCard');
      if (!showBudgets()) { card.style.display = 'none'; return; }
      card.style.display = '';
      const { P, rows } = computeBudgets();
      const runItems = visibleItems().filter(i => !isItemClosed(i) && typeDef(i.type).budget !== false && inMainCur(i));
      const monthly = runItems.filter(i => isRecurring(i) && !NOT_YET.includes(i.status)).reduce((t, i) => t + monthlyEquiv(i), 0);
      const oneOff = runItems.filter(i => !isRecurring(i)).reduce((t, i) => { const a = itemBudget(i, P); return t + a.spent + a.engaged; }, 0);
      document.getElementById('budgetRun').innerHTML = (monthly || oneOff) ? `Abonnements et contrats : <b>${fmtEur(monthly)} par mois</b> · dépenses ponctuelles : <b>${fmtEur(oneOff)}</b> sur ${esc(P.label)}` : '';
      document.getElementById('budgetTitle').textContent = `Budgets ${P.label}`;
      const totalAmount = rows.reduce((t, r) => t + r.amount, 0);
      const totalUsed = rows.reduce((t, r) => t + r.spent + r.engaged, 0);
      const sf = sitesList().includes(siteFilter) ? siteFilter : '';
      document.getElementById('budgetSub').textContent = (sf ? `Site ${sf} (+ fiches groupe) : ` : '') + (totalAmount
        ? `${fmtEur(totalUsed)} consommés sur ${fmtEur(totalAmount)} · le trait vertical indique le rythme prévu à ce jour.`
        : "Indiquer le montant de chaque famille (Régler les familles) pour voir ce qu'il reste.");
      document.getElementById('budgetRows').innerHTML = rows.map(r => {
        const scale = Math.max(r.amount, r.spent + r.engaged + r.planned) || 1;
        const rh = r.line.id === '_none' ? '' : RHYTHMS[lineRhythm(r.line)];
        return `
          <div class="bud-row">
            <div class="bud-top">
              <span class="bud-name">${esc(r.line.name)}${r.line.code ? ` <span class="item-sub">· ${esc(r.line.code)}</span>` : ''}</span>
              <span class="bud-rest" style="color:${r.level === 'high' ? 'var(--danger)' : 'var(--text)'}">${r.amount ? (r.rest >= 0 ? 'Reste ' + fmtEur(r.rest) : '−' + fmtEur(-r.rest)) : '—'}</span>
            </div>
            <div class="bud-bar">${barSegments(r, scale)}${r.amount ? `<span class="pace" style="left:${(r.amount / scale * r.pace * 100).toFixed(1)}%"></span>` : ''}</div>
            <div class="bud-figs">
              <span>Budget annuel <b>${r.amount ? fmtEur(r.amount) : '—'}</b>${rh ? ` (${rh.toLowerCase()})` : ''}</span>
              <span>Dépensé <b>${fmtEur(r.spent)}</b></span>
              <span>Engagé <b>${fmtEur(r.engaged)}</b></span>
              ${r.planned ? `<span>Prévu <b>${fmtEur(r.planned)}</b></span>` : ''}
            </div>
            <span class="badge badge-${r.level}" style="justify-self:start; white-space:normal;">${esc(r.verdict)}</span>
          </div>`;
      }).join('') || '<div class="item-sub">Aucune famille budgétaire. En ajouter depuis « Régler les familles ».</div>';
      document.getElementById('budgetLegend').innerHTML = `
        <span><i class="bud-key" style="background:var(--text-muted)"></i>Dépensé : livré, réalisé, facture reçue ou échéance passée</span>
        <span><i class="bud-key" style="background:var(--text-muted); opacity:0.45"></i>Engagé : commandé, confirmé, échéances à venir</span>
        <span><i class="bud-key" style="background:repeating-linear-gradient(45deg, rgba(124,58,237,0.5) 0 3px, transparent 3px 6px)"></i>Prévu : devis, idée, en préparation</span>`;
    }

    // ---------- Tableau de l'exercice : familles × mois, réel face au prévu ----------
    let budgetTableMode = 'month';
    function setBudgetTableMode(m) { budgetTableMode = m; renderBudgetTable(); }

    function budgetMatrix() {
      const P = fiscalPeriod();
      const months = fiscalMonths(P);
      const lines = budgetLines().filter(l => lineAnnual(l) || !((l.types || []).length && (l.types || []).every(t => !moduleOn(t))));
      const real = Object.fromEntries(lines.map(l => [l.id, Array(12).fill(0)]));
      const outside = Array(12).fill(0);
      visibleItems().forEach(i => {
        if (typeDef(i.type).budget === false) return;
        const l = budgetLineFor(i);
        const arr = (l && real[l.id]) || outside;
        months.forEach((ym, k) => { arr[k] += itemMonthAmount(i, ym); });
      });
      const rows = lines.map(l => ({ line: l, plan: linePlanMonths(l), real: real[l.id] }));
      if (outside.some(v => v > 0.5)) rows.push({ line: { id: '_none', name: 'Hors famille' }, plan: Array(12).fill(0), real: outside });
      const cur = months.indexOf(ymOf(new Date()));
      return { P, months, rows, cur };
    }

    function renderBudgetTable() {
      const card = document.getElementById('budgetTableCard');
      if (!card) return;
      if (!showBudgets() || !budgetLines().length) { card.style.display = 'none'; return; }
      card.style.display = '';
      document.querySelectorAll('#budgetTableMode button').forEach(b => b.classList.toggle('active', b.dataset.m === budgetTableMode));
      const { P, months, rows, cur } = budgetMatrix();
      const quarter = budgetTableMode === 'quarter';
      const cols = quarter ? [0, 1, 2, 3].map(q => ({ label: `T${q + 1}`, sub: quarterLabel(q, P), idx: [q * 3, q * 3 + 1, q * 3 + 2] }))
        : months.map((ym, k) => ({ label: shortMonth(ym), sub: (k === 0 || ym.endsWith('-01')) ? ym.slice(0, 4) : '', idx: [k] }));
      const sum = (arr, idx) => idx.reduce((t, k) => t + arr[k], 0);
      const state_ = idx => (cur < 0 ? (months[0] > ymOf(new Date()) ? 'future' : 'past') : (Math.min(...idx) > cur ? 'future' : 'past'));
      const cell = (real, plan, idx, isNone) => {
        const st = state_(idx);
        const over = !isNone && plan > 0.5 && real > plan + 0.5;
        const cls = over ? (st === 'future' ? 'warn' : 'over') : (st === 'future' ? 'future' : '');
        return `<td class="${cls}"><b>${real > 0.5 ? fmtEur(real) : '–'}</b><span>${isNone ? '' : (plan > 0.5 ? fmtEur(plan) : '–')}</span></td>`;
      };
      const totReal = Array(12).fill(0), totPlan = Array(12).fill(0);
      rows.forEach(r => r.real.forEach((v, k) => { totReal[k] += v; totPlan[k] += r.plan[k]; }));
      const body = rows.map(r => {
        const isNone = r.line.id === '_none';
        return `<tr><th><span>${esc(r.line.name)}</span>${r.line.code ? `<small>${esc(r.line.code)}</small>` : ''}</th>${cols.map(c => cell(sum(r.real, c.idx), sum(r.plan, c.idx), c.idx, isNone)).join('')}${cell(sum(r.real, [...Array(12).keys()]), sum(r.plan, [...Array(12).keys()]), [0], isNone).replace(/class="[^"]*"/, 'class="tot"')}</tr>`;
      }).join('');
      const all = [...Array(12).keys()];
      const foot = `<tr class="total"><th><span>Total</span></th>${cols.map(c => cell(sum(totReal, c.idx), sum(totPlan, c.idx), c.idx, false)).join('')}${cell(sum(totReal, all), sum(totPlan, all), [0], false).replace(/class="[^"]*"/, 'class="tot"')}</tr>`;
      document.getElementById('budgetTable').innerHTML = `<table class="bt">
        <thead><tr><th>Famille</th>${cols.map(c => `<th>${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${body}</tbody><tfoot>${foot}</tfoot></table>`;
    }

    async function exportBudgetTable() {
      const { months, rows } = budgetMatrix();
      const head = ['Famille', 'Code comptable', 'Ligne', ...months.map(ym => ymRange(ym).start.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })), 'Total'];
      const out = [head.map(csvCell).join(';')];
      rows.forEach(r => {
        const line = (kind, arr) => [r.line.name, r.line.code || '', kind, ...arr.map(v => csvNumber(Math.round(v * 100) / 100)), csvNumber(Math.round(arr.reduce((t, v) => t + v, 0) * 100) / 100)].map((v, k) => k > 2 ? '"' + v + '"' : csvCell(v)).join(';');
        if (r.line.id !== '_none') out.push(line('Prévu', r.plan));
        out.push(line('Réel', r.real));
      });
      const ok = await saveFile(`carnet-de-bord-om-budget-${toDateStr(new Date())}.csv`, '﻿' + out.join('\r\n'), 'text/csv');
      if (ok) toast('Tableau budgétaire exporté');
    }

    // ---------- Réglage des familles budgétaires ----------
    let budgetDraft = [];
    const TYPE_NAMES = Object.fromEntries(Object.entries(TYPES).map(([k, d]) => [k, d.label]));

    function openBudgetModal() {
      if (isReadonly) return;
      budgetDraft = JSON.parse(JSON.stringify(budgetLines())).map(b => ({ ...b, rhythm: lineRhythm(b), quarters: lineQuarters(b), months: lineRhythm(b) === 'custom' ? lineMonths(b) : linePlanMonths(b).map(v => Math.round(v * 100) / 100) }));
      const sel = document.getElementById('cfgFiscalStart');
      sel.innerHTML = Array.from({ length: 12 }, (_, k) => `<option value="${k + 1}">${new Date(2026, k, 1).toLocaleDateString('fr-FR', { month: 'long' })}</option>`).join('');
      sel.value = String(state.config.fiscalStartMonth || 1);
      sel.style.display = 'none';
      document.getElementById('fyOther').style.display = '';
      renderFiscalChoice();
      renderBudgetEditRows();
      document.getElementById('budgetModal').classList.add('open');
    }

    function draftFiscalMonths() {
      const m = (parseInt(document.getElementById('cfgFiscalStart').value, 10) || 1) - 1;
      return Array.from({ length: 12 }, (_, k) => new Date(2026, m + k, 1).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''));
    }

    function syncBudgetDraft() {
      document.querySelectorAll('#budgetEditRows .bud-edit-row').forEach((row, k) => {
        const b = budgetDraft[k];
        if (!b) return;
        const v = f => row.querySelector(`[data-f="${f}"]`);
        b.name = v('name').value.trim();
        b.code = v('code').value.trim();
        b.rhythm = v('rhythm').value;
        if (v('amount')) b.amount = num(v('amount').value);
        if (v('q0')) b.quarters = [0, 1, 2, 3].map(q => num(v('q' + q).value));
        if (v('m0')) b.months = Array.from({ length: 12 }, (_, m) => num(v('m' + m).value));
        b.types = [...row.querySelectorAll('[data-f=type]:checked')].map(c => c.value);
        const cats = [...row.querySelectorAll('[data-f=cat]:checked')].map(c => c.value);
        b.categories = cats;
      });
    }

    // Une rubrique ne peut alimenter entièrement qu'une seule famille
    function claimOf(type, k) {
      return budgetDraft.find((b, j) => j !== k && (b.types || []).includes(type) && !(b.categories || []).length) || null;
    }
    function budgetConflicts() {
      const out = [];
      budgetDraft.forEach((b, k) => {
        if ((b.categories || []).length) return;
        (b.types || []).forEach(t => { const o = claimOf(t, k); if (o && budgetDraft.indexOf(o) < k) out.push({ k, type: t, other: o }); });
      });
      return out;
    }

    function previewHtml(b, k) {
      const labels = draftFiscalMonths();
      const plan = linePlanMonths(b);
      const annual = lineAnnual(b);
      const max = Math.max(1, ...plan);
      const q = [0, 1, 2, 3].map(i => plan.slice(i * 3, i * 3 + 3).reduce((t, v) => t + v, 0));
      return `<div class="be-bars">${plan.map((v, m) => `<div title="${labels[m]} : ${fmtEur(v)}"><i style="height:${Math.max(2, v / max * 100).toFixed(0)}%"></i><span>${labels[m].slice(0, 3)}</span></div>`).join('')}</div>
        <div class="be-sum"><b>${annual ? fmtEur(annual) + ' sur l’exercice' : 'Aucun montant'}</b>${annual ? ` · ${q.map((v, i) => `T${i + 1} ${fmtEur(v)}`).join(' · ')}` : ''}</div>`;
    }

    function amountsHtml(b, k) {
      const r = lineRhythm(b);
      const labels = draftFiscalMonths();
      if (r === 'quarter') {
        return `<div class="be-grid4">${[0, 1, 2, 3].map(q => `<label class="be-f">T${q + 1} <small>${labels[q * 3]} → ${labels[q * 3 + 2]}</small><input type="number" min="0" step="1" class="form-control" data-f="q${q}" value="${num(b.quarters && b.quarters[q]) || ''}" oninput="budgetPreview(${k})" /></label>`).join('')}</div>
          <div class="be-help"><input type="number" min="0" step="1" class="form-control" id="beSpread${k}" placeholder="Montant annuel" /><button type="button" class="btn btn-secondary btn-sm" onclick="spreadDraft(${k}, 4)">Répartir sur les 4 trimestres</button></div>`;
      }
      if (r === 'custom') {
        return `<div class="be-grid12">${labels.map((l, m) => `<label class="be-f">${l}<input type="number" min="0" step="1" class="form-control" data-f="m${m}" value="${num(b.months && b.months[m]) || ''}" oninput="budgetPreview(${k})" onpaste="pasteMonths(event, ${k}, ${m})" /></label>`).join('')}</div>
          <div class="be-help"><input type="number" min="0" step="1" class="form-control" id="beSpread${k}" placeholder="Montant annuel" /><button type="button" class="btn btn-secondary btn-sm" onclick="spreadDraft(${k}, 12)">Répartir sur 12 mois</button></div>
          <p class="item-sub">Astuce : copier une ligne de 12 montants dans Excel et la coller dans le premier mois. Les montants entre parenthèses ou suivis de « € » sont reconnus.</p>`;
      }
      return `<div class="be-grid4"><label class="be-f">Montant annuel (€)<input type="number" min="0" step="1" class="form-control" data-f="amount" value="${num(b.amount) || ''}" oninput="budgetPreview(${k})" /></label></div>`;
    }

    function typeChipsHtml(b, k) {
      const avail = t => typeDef(t).budget !== false && (moduleOn(t) || (b.types || []).includes(t));
      const chip = (t, withOwner) => {
        const on = (b.types || []).includes(t);
        const other = claimOf(t, k);
        const conflict = on && other && !(b.categories || []).length;
        return `<label class="${conflict ? 'conflict' : ''}"><input type="checkbox" data-f="type" value="${t}" ${on ? 'checked' : ''} onchange="budgetDraftChanged()" /> ${esc(TYPE_NAMES[t])}${withOwner && other ? ` <small>→ ${esc(other.name || 'sans nom')}</small>` : ''}</label>`;
      };
      const isTaken = t => !(b.types || []).includes(t) && claimOf(t, k);
      const groups = SPACES.map(s => {
        const types = Object.keys(TYPES).filter(t => typeDef(t).space === s.key && avail(t) && !isTaken(t));
        if (!types.length) return '';
        return `<div class="be-group"><span class="be-gl">${s.icon} ${esc(s.short || s.label)}</span><div class="type-chips">${types.map(t => chip(t, false)).join('')}</div></div>`;
      }).join('');
      const taken = Object.keys(TYPES).filter(t => avail(t) && isTaken(t));
      const takenHtml = taken.length ? `<details class="be-cats be-taken"><summary>Rubriques déjà rangées dans une autre famille <span class="item-sub">(${taken.length})</span></summary><div class="type-chips">${taken.map(t => chip(t, true)).join('')}</div></details>` : '';
      const conflicts = (b.types || []).filter(t => claimOf(t, k) && !(b.categories || []).length);
      const warn = conflicts.length ? `<div class="be-warn">⚠️ ${conflicts.map(t => `<b>${esc(TYPE_NAMES[t])}</b> est déjà dans « ${esc(claimOf(t, k).name || 'sans nom')} »`).join(', ')}. Une fiche ne compte que dans une famille : décocher l'une des deux, ou limiter celle-ci à certaines catégories ci-dessous.</div>` : '';
      const catTypes = (b.types || []).filter(t => catsOf(t).length);
      const nCats = (b.categories || []).length;
      const cats = catTypes.length ? `<details class="be-cats" ${nCats ? 'open' : ''}><summary>Limiter à certaines catégories <span class="item-sub">(optionnel${nCats ? ` · ${nCats} choisie${nCats > 1 ? 's' : ''}` : ''})</span></summary>
          ${catTypes.map(t => `<div class="be-group"><span class="be-gl">${esc(TYPE_NAMES[t])}</span><div class="type-chips">${catsOf(t).map(c => `<label><input type="checkbox" data-f="cat" value="${esc(c)}" ${(b.categories || []).includes(c) ? 'checked' : ''} onchange="budgetDraftChanged()" /> ${esc(c)}</label>`).join('')}</div></div>`).join('')}
          <p class="item-sub">Sans catégorie cochée, la famille prend toutes les fiches des rubriques choisies. Avec des catégories, elle ne prend que celles-ci, et le reste va à la famille qui couvre toute la rubrique.</p>
        </details>` : '';
      return `<div class="be-sub">Ce qui alimente cette famille</div>${groups || '<p class="item-sub">Toutes les rubriques actives sont déjà rangées dans une autre famille.</p>'}${warn}${takenHtml}${cats}
        ${!(b.types || []).length ? '<p class="item-sub">Aucune rubrique cochée : seules les fiches rattachées à cette famille à la main y seront comptées (pratique pour les frais postaux, la télécom…).</p>' : ''}`;
    }

    function renderBudgetEditRows() {
      document.getElementById('budgetEditRows').innerHTML = budgetDraft.map((b, k) => `
        <div class="bud-edit-row">
          <div class="be-head">
            <label class="be-f be-name">Nom de la famille<input type="text" class="form-control" data-f="name" value="${esc(b.name || '')}" placeholder="Ex : Locations immobilières" /></label>
            <label class="be-f"><span>Code comptable <small>(optionnel)</small></span><input type="text" class="form-control" data-f="code" value="${esc(b.code || '')}" placeholder="Ex : Rental" /></label>
            <label class="be-f">Rythme<select class="form-control" data-f="rhythm" onchange="budgetDraftChanged()">${Object.entries(RHYTHMS).map(([v, l]) => `<option value="${v}" ${lineRhythm(b) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <button type="button" class="btn btn-secondary btn-sm be-del" style="color: var(--danger-t);" onclick="removeBudgetLine(${k})" aria-label="Supprimer la famille">×</button>
          </div>
          <p class="item-sub be-rh">${lineRhythm(b) === 'month' ? 'Le même montant chaque mois : le budget annuel divisé par 12. L’alerte se déclenche au mois.' : lineRhythm(b) === 'quarter' ? 'Un montant par trimestre de l’exercice. L’alerte se déclenche au trimestre, et un dépassement se reporte sur le trimestre suivant.' : 'Un montant par mois, comme dans un tableau de budget : loyer trimestriel, assurance annuelle… L’alerte se déclenche au mois.'}</p>
          ${amountsHtml(b, k)}
          <div class="be-preview" id="bePrev${k}">${previewHtml(b, k)}</div>
          ${typeChipsHtml(b, k)}
        </div>`).join('') || '<p class="item-sub" style="margin-bottom:10px;">Aucune famille budgétaire.</p>';
    }

    function budgetDraftChanged() {
      syncBudgetDraft();
      rerenderBudgetDraft();
    }
    function setFiscalStart(m) {
      document.getElementById('cfgFiscalStart').value = String(m);
      budgetDraftChanged();
    }
    function showOtherFiscal() {
      const sel = document.getElementById('cfgFiscalStart');
      sel.style.display = 'block';
      document.getElementById('fyOther').style.display = 'none';
      sel.focus();
    }
    function renderFiscalChoice() {
      const sel = document.getElementById('cfgFiscalStart');
      const m = parseInt(sel.value, 10) || 1;
      document.querySelectorAll('#fyChoice button').forEach(b => b.classList.toggle('active', Number(b.dataset.m) === m));
      const other = m > 3;
      if (other) { sel.style.display = 'block'; document.getElementById('fyOther').style.display = 'none'; }
      const now = new Date();
      const y = now.getMonth() + 1 < m ? now.getFullYear() - 1 : now.getFullYear();
      const f = d => d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      document.getElementById('fyPreview').textContent = `Exercice en cours : ${f(new Date(y, m - 1, 1))} → ${f(new Date(y + 1, m - 2, 1))}. Les trimestres et le tableau de l'exercice suivent ce découpage (T1 = ${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][m - 1]} → ${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][(m + 1) % 12]}).`;
    }
    function rerenderBudgetDraft() {
      renderFiscalChoice();
      const modal = document.querySelector('#budgetModal .modal');
      const top = modal ? modal.scrollTop : 0;
      renderBudgetEditRows();
      if (modal) modal.scrollTop = top;
    }

    function budgetPreview(k) {
      syncBudgetDraft();
      const el = document.getElementById('bePrev' + k);
      if (el && budgetDraft[k]) el.innerHTML = previewHtml(budgetDraft[k], k);
    }

    function spreadDraft(k, n) {
      syncBudgetDraft();
      const total = num(document.getElementById('beSpread' + k).value);
      if (!total) { toast('Indiquer d’abord le montant annuel à répartir'); return; }
      const part = Math.round(total / n * 100) / 100;
      if (n === 4) budgetDraft[k].quarters = [part, part, part, part];
      else budgetDraft[k].months = Array(12).fill(part);
      rerenderBudgetDraft();
    }

    // Colle une ligne copiée depuis Excel : « (135 490) € », « - », « 6 490,50 »…
    function parseAmounts(text) {
      return text.trim().split(/\t|\r?\n|;/).map(t => {
        const s = t.replace(/[\s  €]/g, '').replace(/[()]/g, '').replace(/^-$/, '0').replace(',', '.');
        if (s === '' || s === '–') return 0;
        const n = parseFloat(s);
        return isNaN(n) ? null : Math.abs(n);
      }).filter(n => n !== null);
    }
    function pasteMonths(ev, k, m) {
      const text = (ev.clipboardData || window.clipboardData).getData('text');
      if (!/[\t\n;]/.test(text.trim())) return;
      ev.preventDefault();
      syncBudgetDraft();
      const vals = parseAmounts(text);
      const months = lineMonths(budgetDraft[k]);
      vals.slice(0, 12 - m).forEach((v, j) => { months[m + j] = v; });
      budgetDraft[k].months = months;
      rerenderBudgetDraft();
      toast(`${Math.min(vals.length, 12 - m)} montants collés`);
    }

    function addBudgetLine() {
      syncBudgetDraft();
      budgetDraft.push({ id: 'b_' + Date.now(), name: '', code: '', rhythm: 'month', amount: 0, quarters: [0, 0, 0, 0], months: Array(12).fill(0), types: [], categories: [] });
      renderBudgetEditRows();
      const rows = document.querySelectorAll('#budgetEditRows .bud-edit-row');
      const last = rows[rows.length - 1];
      if (last) { last.scrollIntoView({ block: 'center' }); last.querySelector('[data-f=name]').focus(); }
    }

    function removeBudgetLine(k) {
      syncBudgetDraft();
      budgetDraft.splice(k, 1);
      renderBudgetEditRows();
    }

    function saveBudgets() {
      syncBudgetDraft();
      const conflicts = budgetConflicts();
      if (conflicts.length) {
        const c = conflicts[0];
        toast(`${TYPE_NAMES[c.type]} est dans deux familles (« ${c.other.name || 'sans nom'} » et « ${budgetDraft[c.k].name || 'sans nom'} »). Décocher l'une des deux.`);
        return;
      }
      state.config.budgets = budgetDraft.map(b => {
        const r = lineRhythm(b);
        const out = { id: b.id, name: b.name || 'Famille sans nom', code: b.code || '', rhythm: r, types: b.types || [], categories: b.categories || [] };
        if (r === 'quarter') out.quarters = lineQuarters(b);
        if (r === 'custom') out.months = lineMonths(b);
        out.amount = lineAnnual({ ...out, amount: b.amount });
        return out;
      });
      state.config.fiscalStartMonth = parseInt(document.getElementById('cfgFiscalStart').value, 10) || 1;
      closeModal('budgetModal');
      saveState('Familles budgétaires mises à jour');
      toast('Familles budgétaires enregistrées');
    }

    // =====================================================================
    // Factures
    // =====================================================================
    let invoiceFilter = 'todo';
    const INVOICE_STATES = {
      missing: { label: 'Facture manquante ?', cls: 'med' },
      expected: { label: 'Facture attendue', cls: 'neutral' },
      received: { label: 'Reçue – à contrôler', cls: 'accent' },
      checked: { label: 'Contrôlée – à transmettre', cls: 'accent' },
      gap: { label: 'Écart à régler', cls: 'high' },
      sent: { label: 'Transmise à la compta', cls: 'low' },
      paid: { label: 'Payée', cls: 'low' }
    };

    function invoiceState(i) {
      if (isItemClosed(i)) return null;
      const s = i.invoiceStatus || '';
      if (s === 'Payée') return 'paid';
      if (s === 'Transmise à la compta') return 'sent';
      if (s === 'Reçue') return 'received';
      if (s === 'Contrôlée – conforme') return 'checked';
      if (s === 'Contrôlée – écart') return 'gap';
      if (s === 'Attendue') return 'expected';
      if (typeDef(i.type).noInvoice) return null;
      if (!isRecurring(i) && (parseFloat(i.cost) || 0) > 0 && SPENT_STATUSES.includes(i.status)) return 'missing';
      return null;
    }

    function invoiceAge(i) {
      const st = invoiceState(i);
      if (['received', 'checked', 'gap', 'sent', 'paid'].includes(st)) return i.invoiceUpdatedAt ? daysSince(i.invoiceUpdatedAt) : null;
      if (i.type === 'events' && i.eventDate) return -daysUntil(i.eventDate);
      return i.statusChangedAt ? daysSince(i.statusChangedAt) : null;
    }

    function setInvoiceFilter(f, btn) {
      invoiceFilter = f;
      document.querySelectorAll('#invoiceFilters .chip').forEach(c => c.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderInvoices();
    }

    function setInvoice(id, value) {
      if (isReadonly) return;
      const item = state.items.find(i => i.id === id);
      if (!item) return;
      item.invoiceStatus = value;
      item.invoiceUpdatedAt = item.updatedAt = new Date().toISOString();
      saveState(`Facture « ${item.name} » : ${value || 'non suivie'}`);
    }

    function renderInvoices() {
      const box = document.getElementById('invoicesList');
      if (!box) return;
      const groups = { todo: ['missing', 'expected'], received: ['received'], checked: ['checked'], gap: ['gap'], sent: ['sent', 'paid'], all: Object.keys(INVOICE_STATES) };
      const list = visibleItems()
        .map(i => ({ i, st: invoiceState(i) }))
        .filter(x => x.st && groups[invoiceFilter].includes(x.st))
        .sort((a, b) => (invoiceAge(b.i) ?? -1) - (invoiceAge(a.i) ?? -1));
      box.innerHTML = list.length ? list.map(({ i, st }) => {
        const age = invoiceAge(i);
        const amount = parseFloat(i.cost) || 0;
        const ageTxt = (age == null || age < 0 ? '' : (st === 'received' ? ` · reçue il y a ${age} j` : (st === 'missing' || st === 'expected') ? ` · depuis ${age} j` : '')) + (i.invoiceNote ? ' · ' + esc(i.invoiceNote) : '');
        return `
          <div class="item-row">
            <div class="item-main">
              <span class="item-title">${esc(i.name)}</span>
              <span class="item-sub">${esc(TYPE_NAMES[i.type] || '')} · ${amount ? fmtEur(amount) + (isRecurring(i) ? ' (' + esc(i.costPeriod.toLowerCase()) + ')' : '') : 'sans montant'} · ${esc(i.status)}${ageTxt}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="badge badge-${INVOICE_STATES[st].cls}">${INVOICE_STATES[st].label}</span>
              <select class="form-control inv-select edit-only" onchange="setInvoice(${Number(i.id)}, this.value)" aria-label="Statut de la facture">
                ${['', 'Attendue', 'Reçue', 'Contrôlée – conforme', 'Contrôlée – écart', 'Transmise à la compta', 'Payée'].map(v => `<option value="${v}" ${(i.invoiceStatus || '') === v ? 'selected' : ''}>${v === 'Reçue' ? 'Reçue – à contrôler' : (v || (st === 'missing' ? 'Non notée' : 'Non suivie'))}</option>`).join('')}
              </select>
              <button class="btn btn-sm inv-open" onclick="openItemModal('${i.type}', ${Number(i.id)})">${isReadonly ? 'Voir la fiche' : 'Ouvrir la fiche'}</button>
            </div>
          </div>`;
      }).join('') : `<div class="item-sub">${invoiceFilter === 'todo' ? 'Aucune facture à récupérer. 👌' : 'Rien dans cette catégorie.'}</div>`;
    }

    // =====================================================================
    // Demandes & incidents
    // =====================================================================
    let demandesFilter = 'open';
    function setDemandesFilter(f, btn) {
      demandesFilter = f;
      document.querySelectorAll('#demandesFilters .chip').forEach(c => c.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderListOrKanban('demandes', 'demandesList');
    }
    function demandeAge(i) {
      return i.createdAt ? daysSince(i.createdAt) : 0;
    }
    function isDemandeOpen(i) {
      return i.type === 'demandes' && !['Résolue', 'Annulée'].includes(i.status);
    }
    function renderDemandesStats() {
      const el = document.getElementById('demandesStats');
      if (!el) return;
      const all = visibleItems().filter(i => i.type === 'demandes');
      const open = all.filter(isDemandeOpen);
      const since = Date.now() - 90 * 864e5;
      const solved = all.filter(i => i.status === 'Résolue' && i.createdAt && i.statusChangedAt && new Date(i.statusChangedAt).getTime() >= since);
      const avg = solved.length ? solved.reduce((t, i) => t + (new Date(i.statusChangedAt) - new Date(i.createdAt)) / 864e5, 0) / solved.length : null;
      el.textContent = all.length
        ? `${open.length} ouverte${open.length > 1 ? 's' : ''}${open.length ? ' · la plus ancienne depuis ' + Math.max(...open.map(demandeAge)) + ' j' : ''}${avg != null ? ' · délai moyen de résolution sur 90 jours : ' + (avg < 1 ? 'moins d’un jour' : Math.round(avg) + ' j') : ''}`
        : 'Ce que les collègues signalent.';
    }

    function getUrgentEntries() {
      const order = { high: 1, med: 2, low: 3 };
      const labels = { high: 'Haute', med: 'Moyenne', low: 'Basse' };
      return visibleItems()
        .filter(i => !isItemClosed(i) && !isSnoozed(i))
        .map(i => {
          const info = deadlineInfo(i);
          const dueRef = info ? info.ref : null;
          let effUrgency = i.urgency || 'none';
          let badgeText = labels[effUrgency] || '';
          if (info) {
            if (info.level === 'high' || effUrgency === 'none' || effUrgency === 'low') effUrgency = info.level;
            badgeText = info.text;
          }
          if (i.status === 'Bloqué' && effUrgency !== 'high') {
            effUrgency = 'high';
            badgeText = 'Bloqué' + (i.blockedBy ? ' · ' + i.blockedBy : '');
          } else if (i.type === 'flotte' && ['À commander', 'En réparation', 'À restituer'].includes(i.status) && (effUrgency === 'none' || effUrgency === 'low')) {
            effUrgency = 'med';
            badgeText = i.status;
          } else if (isDemandeOpen(i)) {
            const age = demandeAge(i);
            if (age >= 7 && (effUrgency === 'none' || effUrgency === 'low')) { effUrgency = 'med'; badgeText = `Ouverte depuis ${age} j`; }
            else if (age >= 3 && i.status === 'Nouvelle' && effUrgency === 'none') { effUrgency = 'low'; badgeText = 'Pas encore prise en charge'; }
          }
          const ma = moduleAlert(i);
          if (ma && (ma.level === 'high' ? effUrgency !== 'high' : (effUrgency === 'none' || effUrgency === 'low'))) { effUrgency = ma.level; badgeText = ma.text; }
          if (invoiceState(i) === 'gap' && effUrgency !== 'high') { effUrgency = 'high'; badgeText = 'Écart sur facture'; }
          if (effUrgency === 'none' || effUrgency === 'low') {
            const inv = invoiceState(i);
            const age = invoiceAge(i);
            if ((inv === 'missing' || inv === 'expected') && age != null && age >= 14) { effUrgency = 'med'; badgeText = `Facture à récupérer (${age} j)`; }
            else if (inv === 'received' && age != null && age >= 7 && effUrgency === 'none') { effUrgency = 'low'; badgeText = 'Facture à contrôler'; }
            else if (inv === 'checked' && age != null && age >= 3 && effUrgency === 'none') { effUrgency = 'low'; badgeText = 'Facture à transmettre'; }
          }
          return { item: i, effUrgency, badgeText, dueRef };
        })
        .filter(x => x.effUrgency !== 'none')
        .sort((a, b) => (order[a.effUrgency] - order[b.effUrgency]) || (a.dueRef || '9999').localeCompare(b.dueRef || '9999'));
    }

    // « En un coup d'œil » : 4 cases cliquables, sans redite avec le bandeau
    function renderKPIs() {
      const items = visibleItems();
      const tiles = [];
      const today = todayStr();
      // Échéances sous 7 jours (hors étapes de checklist, comptées à part)
      const soon = calendarEntries().filter(e => e.kind !== 'step' && e.date >= today && daysUntil(e.date) <= 7);
      const soonIds = new Set(soon.map(e => e.item.id));
      const next = soon[0];
      tiles.push({ label: 'Échéances sous 7 jours', n: soonIds.size, go: 'calendrier',
        level: soon.some(e => daysUntil(e.date) <= 2) ? 'high' : soonIds.size ? 'med' : 'ok',
        detail: next ? `Prochaine : ${next.item.name} · ${daysUntil(next.date) === 0 ? "aujourd'hui" : formatDateFr(next.date)}` : 'Rien dans les 7 prochains jours' });
      if (tabVisible('factures')) {
        const st = items.map(invoiceState);
        const get = st.filter(x => x === 'missing' || x === 'expected').length;
        const check = st.filter(x => x === 'received' || x === 'checked').length;
        const gap = st.filter(x => x === 'gap').length;
        const parts = [get && `${get} à récupérer`, check && `${check} à contrôler ou transmettre`, gap && plural(gap, 'écart', 'écarts')].filter(Boolean);
        tiles.push({ label: 'Factures à traiter', n: get + check + gap, go: 'factures', level: gap ? 'high' : (get + check) ? 'med' : 'ok', detail: parts.join(' · ') || 'Tout est à jour' });
      }
      if (tabVisible('demandes')) {
        const open = items.filter(isDemandeOpen);
        const old = open.filter(i => demandeAge(i) >= 7).length;
        const fresh = open.filter(i => i.status === 'Nouvelle').length;
        tiles.push({ label: 'Demandes ouvertes', n: open.length, go: 'demandes', level: old ? 'high' : open.length ? 'med' : 'ok',
          detail: open.length ? [old && `${old} depuis plus de 7 jours`, fresh && `${fresh} pas encore prise${fresh > 1 ? 's' : ''} en charge`].filter(Boolean).join(' · ') || 'Toutes en cours de traitement' : 'Aucune demande en attente' });
      }
      if (tabVisible('checklists')) {
        const open = state.checklists.filter(c => (c.tasks || []).some(t => !isTaskDone(t)));
        const steps = checklistAlerts();
        const late = steps.filter(x => x.d < 0).length;
        tiles.push({ label: 'Checklists en cours', n: open.length, go: 'checklists', level: late ? 'high' : steps.length ? 'med' : 'ok',
          detail: late ? `${plural(late, 'étape en retard', 'étapes en retard')}` : steps.length ? `${plural(steps.length, 'étape', 'étapes')} cette semaine` : open.length ? 'Rien d’urgent cette semaine' : 'Aucune checklist en cours' });
      }
      document.getElementById('kpiGrid').innerHTML = tiles.map(t => `
        <button type="button" class="card kpi-tile lvl-${t.level}" onclick="switchTab('${t.go}')">
          <span class="kpi-label">${esc(t.label)}</span>
          <span class="kpi-value">${t.n}${t.level === 'ok' ? '<span class="kpi-ok">✓</span>' : ''}</span>
          <span class="kpi-detail">${esc(t.detail)}</span>
          <span class="kpi-go">Voir →</span>
        </button>`).join('');
    }

    function daysUntil(dateStr) {
      if (!dateStr) return null;
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const target = new Date(dateStr + 'T00:00:00');
      return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
    }

    let laterOpen = store.get('office_ops_later_open') !== 'false';
    function renderUrgent() {
      const urgents = allUrgent();
      const container = document.getElementById('urgentList');
      const snoozed = snoozedList();
      const snoozedHtml = snoozed.length ? `<details class="urg-later" style="margin-top:10px;">
          <summary class="urg-head"><span class="chev">›</span> ⏸️ Reportés <span class="badge badge-neutral">${snoozed.length}</span><span class="item-sub" style="font-weight:500;">reviennent tout seuls à la date choisie</span></summary>
          <div class="urg-group">${snoozed.map(x => `<div class="item-row clickable" onclick="keyOpen('${x.key}')">
            <div class="item-main"><span class="item-title">${esc(x.label)}</span><span class="item-sub">${esc(x.sub)} · retour le ${formatDateFr(x.until)}${x.count >= 2 ? ' · reporté ' + x.count + ' fois' : ''}</span></div>
            <button type="button" class="btn btn-secondary btn-sm edit-only" onclick="event.stopPropagation(); unsnooze('${x.key}')">Reprendre maintenant</button>
          </div>`).join('')}</div>
        </details>` : '';
      if (!urgents.length) {
        container.innerHTML = '<div class="item-sub">Rien à traiter pour le moment. 👌</div>' + snoozedHtml;
        return;
      }
      const poleLabel = t => (POLES.find(p => p.type === t) || {}).label || '';
      const siteOf = i => (sitesList().length && i.site ? ' · ' + i.site : '');
      const row = x => {
        if (x.kind === 'cl') {
          const owners = [...new Set(x.steps.map(s => s.t.owner).filter(Boolean))];
          return `
        <div class="item-row clickable" onclick="openChecklist(${x.cIdx})" title="Ouvrir la checklist">
          <div class="item-main">
            <span class="item-title">📋 ${esc(x.cl.title)}</span>
            <span class="item-sub">Prochaine : ${esc(x.steps[0].t.text)} · ${formatDateFr(x.due)}${owners.length ? ' · ' + esc(owners.join(', ')) : ''}</span>
          </div>
          <div class="urg-actions"><span class="badge badge-${x.effUrgency}">${esc(x.badgeText)}</span></div>
        </div>`;
        }
        const i = x.item;
        return `
        <div class="item-row clickable" onclick="openItemModal('${i.type}', ${Number(i.id)})" title="Ouvrir la fiche">
          <div class="item-main">
            <span class="item-title">${esc(i.name)}</span>
            <span class="item-sub">${esc(poleLabel(i.type))}${esc(siteOf(i))} · ${esc(i.status)}${x.dueRef ? ' · ' + (x.dueRef === noticeDeadline(i) ? 'Résilier avant le ' : 'Échéance ') + formatDateFr(x.dueRef) : ''}${i.notes ? ' · ' + esc(i.notes) : ''}</span>
          </div>
          <div class="urg-actions">${pinBtn(x.key)}${snoozeBtn(x.key)}<span class="badge badge-${x.effUrgency}">${esc(x.badgeText)}</span></div>
        </div>`;
      };
      const now = urgents.filter(x => x.effUrgency === 'high');
      const later = urgents.filter(x => x.effUrgency !== 'high');
      container.innerHTML = `
        <div class="urg-head">🔴 Maintenant <span class="badge badge-high">${now.length}</span><span class="item-sub" style="font-weight:500;">blocages, retards, écarts, échéances proches</span></div>
        <div class="urg-group">${now.length ? now.map(row).join('') : '<div class="item-sub">Rien d’urgent. 👌</div>'}</div>
        ${later.length ? `<details class="urg-later" ${laterOpen ? 'open' : ''} ontoggle="laterOpen=this.open; store.set('office_ops_later_open', String(this.open));">
          <summary class="urg-head"><span class="chev">›</span> À anticiper <span class="badge badge-med">${later.length}</span><span class="item-sub" style="font-weight:500;">à préparer dans les semaines qui viennent</span></summary>
          <div class="urg-group">${later.map(row).join('')}</div>
        </details>` : ''}${snoozedHtml}`;
    }

    function toggleHideDone() {
      hideDone = !hideDone;
      store.set('office_ops_hide_done', String(hideDone));
      renderAll();
    }

    function renderViewToggles() {
      document.querySelectorAll('.vt').forEach(el => {
        el.innerHTML = `
          <button type="button" aria-pressed="${viewMode === 'list'}" onclick="setViewMode('list')">Liste</button>
          <button type="button" aria-pressed="${viewMode === 'kanban'}" onclick="setViewMode('kanban')">Kanban</button>
          <button type="button" aria-pressed="${hideDone}" onclick="toggleHideDone()" title="Masquer ce qui est terminé">Masquer terminé</button>
        `;
      });
    }

    function setViewMode(mode) {
      viewMode = mode;
      store.set('office_ops_view', mode);
      renderAll();
    }

    function setAdminFilter(f, btn) {
      adminFilter = f;
      document.querySelectorAll('#adminFilters .chip').forEach(c => c.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderListOrKanban('admin', 'adminList');
    }

    function setEventsFilter(f, btn) {
      eventsFilter = f;
      document.querySelectorAll('#eventsFilters .chip').forEach(c => c.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderListOrKanban('events', 'eventsList');
    }

    function itemMetaBadges(i) {
      const tCount = (i.tasks || []).length;
      const tDone = (i.tasks || []).filter(t => t.done).length;
      const lCount = (i.links || []).length;
      let html = '';
      if (i.type === 'fournisseurs') { const n = supplierLinks(i).length; if (n) html += `<span class="badge badge-neutral">🔗 ${plural(n, 'fiche liée', 'fiches liées')}</span>`; }
      const dl = deadlineInfo(i);
      if (dl) html += `<span class="badge badge-${dl.level}">${esc(dl.text)}</span>`;
      if (i.type === 'events' && i.eventDate && i.status !== 'Réalisé / Publié' && i.status !== 'Annulé') {
        const d = daysUntil(i.eventDate);
        if (d >= 0 && d <= 30) {
          html += `<span class="badge badge-${d <= 7 ? 'high' : 'med'}">${d === 0 ? "Aujourd'hui" : 'Dans ' + d + 'j'}</span>`;
        }
      }
      if (i.type === 'events' && i.eventInviteStatus) {
        html += `<span class="badge badge-neutral">${esc(i.eventInviteStatus)}</span>`;
      }
      if (i.noticeValue && noticeDeadline(i)) html += `<span class="badge badge-neutral">Préavis ${esc(i.noticeValue)} ${esc(i.noticeUnit || 'mois')}</span>`;
      if (i.licRenewalType) html += `<span class="badge badge-neutral">${esc(i.licRenewalType)}</span>`;
      if (i.renewalType) html += `<span class="badge badge-neutral">${esc(i.renewalType)}</span>`;
      if (tCount) html += `<span class="badge badge-neutral">${tDone}/${tCount} tâches</span>`;
      if (lCount) html += `<span class="badge badge-neutral">🔗 ${lCount}</span>`;
      if (i.status === 'Bloqué' && i.blockedBy) html += `<span class="badge badge-high">${esc(i.blockedBy)}</span>`;
      const inv = invoiceState(i);
      if (inv && inv !== 'paid' && inv !== 'sent') html += `<span class="badge badge-${INVOICE_STATES[inv].cls}">🧾 ${INVOICE_STATES[inv].label}</span>`;
      if (isDemandeOpen(i)) html += `<span class="badge badge-${demandeAge(i) >= 7 ? 'med' : 'neutral'}">Depuis ${demandeAge(i)} j</span>`;
      const ma = moduleAlert(i);
      if (ma) html += `<span class="badge badge-${ma.level}">${esc(ma.text)}</span>`;
      if (i.type === 'licences') {
        const b = parseFloat(xv(i, 'seatsBought')), u = parseFloat(xv(i, 'seatsUsed'));
        if (!isNaN(b) && !isNaN(u) && u < b) html += `<span class="badge badge-accent">${b - u} siège${b - u > 1 ? 's' : ''} inutilisé${b - u > 1 ? 's' : ''}</span>`;
      }
      return html;
    }

    // « Terminé » pour le filtre Masquer : traité OU sorti du périmètre (résilié, annulé…)
    function isItemDone(i) {
      const pole = POLES.find(p => p.type === i.type);
      return pole ? (pole.doneStatuses.includes(i.status) || pole.closedStatuses.includes(i.status)) : false;
    }

    function formatContact(c) {
      if (!c) return '';
      const safe = esc(c);
      const emailMatch = safe.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (emailMatch) {
        const email = emailMatch[0];
        return safe.replace(email, `<a href="mailto:${email}" style="color: var(--accent-t); text-decoration:underline;" onclick="event.stopPropagation();">${email}</a>`);
      }
      return safe;
    }

    function itemSubline(i) {
      const parts = [];
      if (sitesList().length && i.site) parts.push('🏢 ' + esc(i.site));
      if (i.collab) parts.push(i.collabId && personById(i.collabId) ? `<button type="button" class="link-btn person-link" onclick="event.stopPropagation(); openPerson('${esc(i.collabId)}')" title="Voir la fiche de la personne">👤 ${esc(i.collab)}</button>` : '👤 ' + esc(i.collab));
      parts.push(esc(i.category));
      parts.push(...genericSubline(i));
      if (i.location) parts.push('📍 ' + esc(i.location));
      if (i.provider) parts.push('🔧 ' + esc(i.provider));
      if (i.type === 'demandes' && i.status === 'Résolue' && i.createdAt && i.statusChangedAt) {
        const d = Math.round((new Date(i.statusChangedAt) - new Date(i.createdAt)) / 864e5);
        parts.push(`résolue en ${d < 1 ? 'moins d’un jour' : d + ' j'}`);
      }
      if (i.expenseDate && i.type !== 'events') parts.push('🗓 ' + formatDateFr(i.expenseDate));
      if (i.eventDate) parts.push('📅 ' + formatDateFr(i.eventDate));
      if (i.eventLocation) parts.push('📍 ' + esc(i.eventLocation));
      if (i.eventParticipants) parts.push('👥 ' + esc(i.eventParticipants) + ' pers.');
      if (i.eventBudget) parts.push('Budget : ' + fmtMoney(parseFloat(i.eventBudget), itemCur(i), 2));
      if (i.cost) {
        parts.push((i.type === 'events' ? 'Réel : ' : '') + fmtMoney(parseFloat(i.cost), itemCur(i), 2)
          + (i.costPeriod && i.costPeriod !== 'Ponctuel' ? ' (' + esc(i.costPeriod.toLowerCase()) + ')' : ''));
      }
      if (i.contact) parts.push(formatContact(i.contact));
      if (i.notes) parts.push(esc(i.notes));
      return parts.join(' · ');
    }

    function renderListOrKanban(type, targetId) {
      if (!document.getElementById(targetId)) return;
      let list = visibleItems().filter(i => i.type === type);
      if (type === 'admin') {
        if (adminFilter === 'due90') {
          list = list.filter(i => !!deadlineInfo(i));
        } else if (adminFilter === 'tacite') {
          list = list.filter(i => i.renewalType === 'Tacite reconduction');
        } else if (adminFilter === 'archived') {
          list = list.filter(i => i.status === 'Résilié / Archivé');
        }
      }
      if (type === 'events') {
        if (eventsFilter === 'upcoming') {
          list = list.filter(i => i.status !== 'Réalisé / Publié' && i.status !== 'Annulé' && (!i.eventDate || daysUntil(i.eventDate) >= 0));
        } else if (eventsFilter === 'prep') {
          list = list.filter(i => ['Idée / Brouillon', 'En préparation', 'Devis / Validation'].includes(i.status));
        } else if (eventsFilter === 'done') {
          list = list.filter(i => i.status === 'Réalisé / Publié');
        }
        list.sort((a, b) => {
          if (!a.eventDate && !b.eventDate) return 0;
          if (!a.eventDate) return 1;
          if (!b.eventDate) return -1;
          return a.eventDate.localeCompare(b.eventDate);
        });
      }
      if (type === 'demandes') {
        if (demandesFilter === 'open') list = list.filter(isDemandeOpen);
        else if (demandesFilter === 'waiting') list = list.filter(i => i.status === 'En attente prestataire');
        else if (demandesFilter === 'resolved') list = list.filter(i => i.status === 'Résolue');
        const rank = { high: 0, med: 1, low: 2, none: 3 };
        list.sort((a, b) => (isDemandeOpen(b) - isDemandeOpen(a)) || ((rank[a.urgency] ?? 3) - (rank[b.urgency] ?? 3)) || (demandeAge(b) - demandeAge(a)));
      }
      if (typeDef(type).stock || type === 'securite' || type === 'procedures' || type === 'stock_mouvements') {
        // Les plus urgents d'abord
        const lv = i => { const d = deadlineInfo(i), m = moduleAlert(i); return (d && d.level === 'high') || (m && m.level === 'high') ? 0 : (d || m) ? 1 : 2; };
        list.sort((a, b) => lv(a) - lv(b) || a.name.localeCompare(b.name, 'fr'));
      }
      if (hideDone) list = list.filter(i => !isItemDone(i));
      const container = document.getElementById(targetId);
      const total = list.length;
      list = applyListTools(type, list);
      ensureListTools(type, container, list.length, visibleItems().filter(i => i.type === type).length);
      if (!list.length) {
        container.className = 'item-list';
        container.innerHTML = `<div class="empty-state">${total ? 'Aucune fiche ne correspond aux filtres.' : `Rien d'enregistré pour l'instant.${isReadonly ? '' : ` Une liste existe déjà dans Excel ? <button type="button" class="link-btn" onclick="openImportModal('${type}')">Importer depuis Excel</button>`}`}</div>`;
        return;
      }

      if (viewMode === 'list') {
        container.className = 'item-list';
        container.innerHTML = list.map(i => `
          <div class="item-row">
            <div class="item-main">
              <span class="item-title">${esc(i.name)}</span>
              <span class="item-sub">${itemSubline(i)}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${itemMetaBadges(i)}
              <span class="badge badge-neutral">${esc(i.status)}</span>
              ${stockControls(i)}
              ${!itemSettled(i) || isPinned('i:' + i.id) ? pinBtn('i:' + i.id) : ''}
              ${type === 'devis' && (i.offers || []).length ? `<button class="btn btn-secondary btn-sm" onclick="copyOffers(${Number(i.id)})">Copier le comparatif</button>` : ''}
              <button class="btn btn-secondary btn-sm" onclick="openItemModal('${type}', ${Number(i.id)})">${isReadonly ? 'Voir' : 'Modifier'}</button>
            </div>
          </div>
        `).join('');
      } else {
        container.className = 'kanban';
        // Colonnes = statuts propres à la rubrique + éventuels anciens statuts encore utilisés
        const base = getStatuses(type);
        const legacy = [...new Set(list.map(i => i.status))].filter(s => s && !base.includes(s));
        const columns = [...base, ...legacy];
        container.innerHTML = columns.map(st => {
          const colItems = list.filter(i => i.status === st);
          return `
            <div class="kcol" data-status="${esc(st)}" ondragover="event.preventDefault(); this.classList.add('over');" ondragleave="this.classList.remove('over');" ondrop="dropKanban(event, this.dataset.status, this)">
              <div class="kh"><span>${esc(st)}</span><span>${colItems.length}</span></div>
              ${colItems.length ? colItems.map(i => `
                <div class="kcard" draggable="${!isReadonly}" ondragstart="draggedItemId=${Number(i.id)}; this.classList.add('dragging');" ondragend="this.classList.remove('dragging');" onclick="openItemModal('${type}', ${Number(i.id)})">
                  <div class="item-title" style="font-size:14px;">${esc(i.name)}</div>
                  <div class="item-sub" style="font-size:12px;">${i.collab ? '👤 ' + esc(i.collab) + ' · ' : ''}${esc(i.category)}${i.cost ? ' · ' + fmtMoney(parseFloat(i.cost), itemCur(i), 2) : ''}</div>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">${itemMetaBadges(i)}</div>
                  ${isReadonly ? '' : `<select class="form-control touch-only kc-status" aria-label="Changer le statut" onclick="event.stopPropagation()" onchange="setItemStatus(${Number(i.id)}, this.value)">${columns.map(s => `<option value="${esc(s)}" ${s === i.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`}
                </div>
              `).join('') : `<div class="kempty">${isReadonly ? '—' : 'Glisser ici'}</div>`}
            </div>
          `;
        }).join('');
      }
    }

    function dropKanban(e, newStatus, colEl) {
      e.preventDefault();
      colEl.classList.remove('over');
      if (isReadonly || !draggedItemId) return;
      const id = draggedItemId;
      draggedItemId = null;
      setItemStatus(id, newStatus);
    }

    function setItemStatus(id, newStatus) {
      if (isReadonly) return;
      const item = state.items.find(i => i.id === id);
      if (!item || item.status === newStatus) return;
      item.status = newStatus;
      item.statusChangedAt = item.updatedAt = new Date().toISOString();
      saveState(`Statut de « ${item.name} » passé à « ${newStatus} »`);
    }


    const RH_TEMPLATES = {
    absence: [
      {"text": "J-10 : Lister les échéances, validations et livraisons prévues pendant l'absence", "detail": "Contrats à renouveler, factures à transmettre, événements, réceptions attendues.", "owner": "OM"},
      {"text": "J-7 : Désigner le binôme et lui transmettre la fiche « Passation OM »", "detail": "Qui gère quoi, quoi traiter en urgence, qui contacter pour chaque sujet.", "owner": "OM"},
      {"text": "J-5 : Donner au binôme les accès critiques (badges, alarme, comptes fournisseurs)", "detail": "Passer par le gestionnaire de mots de passe de l'entreprise : ne jamais les écrire dans cet outil.", "owner": "OM"},
      {"text": "J-3 : Prévenir les prestataires et les équipes de l'absence et du contact de remplacement", "detail": "", "owner": "OM"},
      {"text": "J-2 : Traiter ou reprogrammer les relances en cours", "detail": "Dans « Ma semaine », décaler ou confier chaque relance.", "owner": "OM"},
      {"text": "J-1 : Vérifier les commandes et livraisons attendues pendant l'absence", "detail": "", "owner": "OM"},
      {"text": "J-1 : Activer le message d'absence avec le nom du remplaçant", "detail": "", "owner": "OM"},
      {"text": "J+5 : Faire le point avec le binôme et reprendre les relances", "detail": "", "owner": "OM"}
    ],
          onboarding: [
        {"text": "J-30 à J-15 : Préparer et envoyer la promesse d'embauche", "detail": "Vérifier l'intitulé exact du poste, la rémunération, la date d'entrée, le statut (cadre/non-cadre) et la durée de la période d'essai.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-30 à J-15 : Demander les infos admin, RIB et la préférence matériel / adaptations de poste", "detail": "Collecter pièce d'identité, carte Vitale/attestation, RIB, justificatif de domicile, choix OS (Mac/PC) et besoins ergonomiques éventuels. Ces documents se rangent dans le SIRH ou le dossier RH, jamais dans cet outil.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-30 à J-15 : Commander la machine, clavier, souris, téléphone, EPI", "detail": "Passer commande auprès du fournisseur IT en tenant compte des délais de livraison (minimum 10 jours ouvrés).", "owner": "OM"},
        {"text": "J-15 à J-7 : Réceptionner la promesse d'embauche signée et préparer le contrat de travail", "detail": "Archiver la promesse signée, rédiger le contrat (clauses spécifiques, télétravail, non-concurrence) et le faire valider.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-15 à J-7 : Attribuer un buddy / parrain et annoncer le recrutement en interne", "detail": "Désigner un binôme hors ligne hiérarchique directe, lui briefer son rôle et poster l'annonce d'arrivée sur le canal interne.", "owner": "Manager"},
        {"text": "J-15 à J-7 : Planifier les entretiens RH (welcome, J+14, J+30, J+90) et rappels de PE", "detail": "Envoyer les invitations agenda dès maintenant pour bloquer les créneaux du manager, du buddy et des RH.", "owner": "RH"},
        {"text": "J-7 à J-2 : Envoyer le mail de pré-boarding (infos pratiques, adresse, heure, programme du Jour J)", "detail": "Préciser l'adresse, le code d'accès, l'heure d'arrivée, le nom de la personne qui accueille, le programme du Jour J et les documents à apporter.", "owner": "OM"},
        {"text": "J-7 à J-2 : Créer les accès logiciels métiers, adresse mail et listes de diffusion", "detail": "Créer le compte Google Workspace / Microsoft, Slack, Notion, SIRH et ajouter aux groupes d'équipe. Stagiaires, alternants et freelances aussi : vérifier qu'une adresse mail est bien prévue.", "owner": "IT"},
        {"text": "J-7 à J-2 : Préparer le Welcome Pack, badge, clefs et choisir une place dans les locaux", "detail": "Programmer le badge d'accès, tester les clefs, préparer le kit d'accueil (mug, carnet, goodies) et identifier le bureau.", "owner": "OM"},
        {"text": "J-7 à J-2 : Inviter l'équipe au petit-déjeuner d'accueil et ajouter aux rituels / anniversaires", "detail": "Envoyer l'invitation calendrier pour le matin du Jour J et renseigner la date d'anniversaire dans l'outil interne.", "owner": "OM"},
        {"text": "J-1 : Faire la DPAE (obligation légale avant l'embauche)", "detail": "Déclaration préalable à l'embauche obligatoire sur le site de l'URSSAF avant la prise de poste effective (conserver l'accusé de réception).", "owner": "RH", "skip": ["Stage", "Freelance"]},
        {"text": "J-1 : Inscrire le collaborateur dans le registre unique du personnel et archiver les docs", "detail": "Ajouter l'entrée (nom, prénom, poste, date d'entrée, type de contrat) et classer le dossier numérique.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-1 : Vérifier que le poste informatique est prêt et à jour", "detail": "Allumer la machine, installer les mises à jour OS, les logiciels de base, le gestionnaire de mots de passe et tester la connexion Wi-Fi.", "owner": "IT"},
        {"text": "Jour J : Accueillir le collaborateur et partager le petit-déjeuner d'accueil", "detail": "Réceptionner à l'entrée, faire le tour des locaux (cuisine, salles de réunion, sanitaires, issues de secours) et présenter l'équipe.", "owner": "OM"},
        {"text": "Jour J : Remettre machine, accès, clefs et Welcome Pack", "detail": "Faire tester la connexion au poste et au badge en direct. Créer les fiches Matériel et Accès à son nom.", "owner": "OM"},
        {"text": "Jour J : Signer le contrat, remettre les documents légaux (DU mutuelle, droit à l'image, charte IT/RGPD)", "detail": "Signature des deux exemplaires du contrat, remise de la DU mutuelle/prévoyance, formulaire droit à l'image et charte informatique / RGPD.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "Jour J : Activer les avantages (titres-restaurant, justificatif transport, mutuelle/prévoyance)", "detail": "Créer le compte titres-restaurant, récupérer le justificatif de transport (Navigo / forfait mobilités) et lancer l'affiliation mutuelle.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "Jour J : Faire rencontrer le manager, l'équipe et la direction", "detail": "Organiser les premiers points de prise de contact (15–30 min chacun) selon le programme envoyé.", "owner": "Manager"},
        {"text": "Jour J : Donner accès à la documentation RH et planifier la visite médicale (sous 3 mois)", "detail": "Partager le livret d'accueil / Notion RH et prendre rendez-vous à la médecine du travail (à réaliser sous 3 mois).", "owner": "RH", "skip": ["Freelance"]},
        {"text": "Semaine 1 : Organiser une session de prise en main des outils collaboratifs (Slack, Notion, Drive)", "detail": "Atelier de 30 min sur les bonnes pratiques internes (canaux Slack, arborescence Drive, pages Notion).", "owner": "OM"},
        {"text": "Semaine 1 : Faire le point de fin de première semaine avec le manager", "detail": "Premières impressions, questions en suspens, ce qui manque encore (matériel, accès, informations).", "owner": "Manager"},
        {"text": "J+14 : Faire un point d'intégration (ressenti, conditions matérielles, télétravail)", "detail": "Échange informel de 20 min sur le ressenti global, le confort matériel et la mise en place du télétravail.", "owner": "RH"},
        {"text": "J+30 : Présenter/suivre les objectifs de la PE, envoyer et analyser le rapport d'étonnement", "detail": "Vérifier que le manager a fixé les objectifs, envoyer le questionnaire d'étonnement et analyser les retours.", "owner": "Manager", "skip": ["Stage", "Freelance"]},
        {"text": "J+45 à J+90 : Suivre les objectifs de la période d'essai et faire le bilan croisé (J+90)", "detail": "Point à mi-parcours puis bilan croisé (collaborateur + manager) à J+90 sur la montée en compétences.", "owner": "Manager", "skip": ["Stage", "Freelance"]},
        {"text": "PE (J-15 avant fin) : Alerte renouvellement ou validation définitive avec le manager", "detail": "Relancer le manager pour acter la validation définitive ou le renouvellement écrit dans les délais légaux. La date se calcule à partir de la fin de période d'essai indiquée sur la checklist.", "owner": "Manager", "skip": ["Stage", "Freelance"]}
      ],
      fournisseur: [
        { text: "J-120 : Relire le contrat (durée, reconduction, préavis, indexation)", detail: "La date limite de préavis est calculée dans la fiche du contrat : c'est elle qui fixe le calendrier." },
        { text: "J-120 : Faire le bilan du fournisseur (qualité, réactivité, incidents, prix)", detail: "Reprendre les demandes et incidents liés, puis mettre à jour son évaluation dans l'annuaire des fournisseurs." },
        "J-100 : Recueillir les besoins des équipes pour la suite",
        { text: "J-90 : Consulter 2 ou 3 fournisseurs", detail: "Utiliser Devis & mise en concurrence pour comparer et garder la trace du choix." },
        { text: "J-75 : Négocier les conditions (prix, niveau de service, pénalités, durée)", detail: "Préparer ses arguments : volumes, ancienneté, offres concurrentes, incidents de l'année." },
        "J-60 : Décider : reconduire, renégocier ou changer, et le faire valider",
        { text: "Avant la date limite de préavis : envoyer la résiliation en recommandé avec AR (en cas de changement)", detail: "Garder l'accusé de réception dans la fiche du contrat." },
        "Signer le nouveau contrat ou l'avenant et le joindre à la fiche",
        "Mettre à jour la fiche du contrat (échéance, préavis, montant) et la famille budgétaire",
        "Prévenir les équipes et organiser la transition (accès, clés, interlocuteurs)"
      ],
      affichages: [
        { text: "Coordonnées de l'inspection du travail (adresse, téléphone, nom de l'inspecteur)", detail: "La liste exacte dépend de l'effectif et de la convention collective : à vérifier avec les RH ou un conseil." },
        "Coordonnées du service de santé au travail",
        "Numéros d'urgence (SAMU 15, pompiers 18, police 17, 112)",
        { text: "Consignes de sécurité incendie et plan d'évacuation", detail: "Avec le nom des personnes chargées de l'évacuation et le matériel d'extinction." },
        "Horaires collectifs de travail et durée des repos",
        "Convention collective applicable et modalités de consultation",
        "Textes sur l'égalité de rémunération entre les femmes et les hommes",
        { text: "Textes sur le harcèlement moral et sexuel, et contacts utiles", detail: "Référent harcèlement, médecin du travail, inspection du travail, Défenseur des droits." },
        "Textes sur la lutte contre les discriminations à l'embauche",
        "Interdiction de fumer et de vapoter",
        "Modalités d'accès au document unique (DUERP)",
        { text: "Règlement intérieur (obligatoire à partir de 50 salariés)", detail: "Avec la date d'entrée en vigueur et le lieu où il peut être consulté." },
        { text: "Vérifier une fois par an que tout est à jour et lisible", detail: "Ajouter une revue annuelle dans Bâtiment → Sécurité, catégorie « Affichages obligatoires »." }
      ],
      rgpd: [
        { text: "Tenir à jour le registre des traitements de données personnelles", detail: "RH et paie, candidats, visiteurs, vidéosurveillance, badges… : finalité, durée de conservation, destinataires." },
        "Désigner un référent RGPD (ou un DPO quand il est obligatoire)",
        "Vérifier les mentions d'information (salariés, candidats, visiteurs)",
        "Vérifier les clauses RGPD des contrats avec les prestataires qui traitent des données",
        "Activer la double authentification sur les outils critiques (messagerie, SIRH, banque)",
        "Déployer un gestionnaire de mots de passe",
        "Vérifier les sauvegardes et tester une restauration",
        "Activer les mises à jour automatiques des postes et des logiciels",
        { text: "Revoir les accès : retirer ceux des personnes parties et des anciens prestataires", detail: "Les offboardings en cours listent les licences et accès encore actifs." },
        "Séparer le wifi invités du réseau interne",
        "Sensibiliser les équipes au phishing (rappel ou exercice)",
        { text: "Afficher la procédure en cas d'incident ou de fuite de données", detail: "Qui prévenir en interne ; une violation de données doit être notifiée à la CNIL dans les 72 heures si elle présente un risque." }
      ],
      demenagement: [
        { text: "M-6 : Définir le besoin (surface, postes, salles, stockage, budget, localisation) et le valider avec la direction", detail: "Partir des effectifs prévus à 2-3 ans, du taux de présence (télétravail) et des besoins des équipes." },
        { text: "M-6 : Vérifier le préavis du bail actuel et donner congé dans les délais", detail: "Voir la fiche Bail : la date limite de préavis y est calculée." },
        { text: "M-5 : Rechercher et visiter des locaux, comparer les offres", detail: "Utiliser Devis & mise en concurrence pour garder la trace du comparatif." },
        "M-4 : Signer le nouveau bail et l'état des lieux d'entrée",
        "M-4 : Établir le plan d'aménagement (postes, salles, stockage) avec les équipes",
        { text: "M-3 : Consulter les déménageurs (au moins 2 devis) et choisir", detail: "Préciser volumes, accès, monte-charge, horaires et assurance." },
        "M-3 : Prévoir réseau, fibre, wifi et téléphonie avec le prestataire IT",
        "M-2 : Transférer ou souscrire les contrats (énergie, ménage, maintenance, assurance multirisque)",
        "M-2 : Commander le mobilier et les équipements manquants",
        "M-1 : Informer les équipes (planning, consignes, cartons) et les partenaires",
        "M-1 : Mettre à jour l'adresse (siège social si concerné, fournisseurs, banques, site web) et organiser la réexpédition du courrier",
        "S-1 : Préparer badges, clés et accès des nouveaux locaux",
        "Jour J : Coordonner le déménagement et vérifier l'installation des postes",
        "J+7 : État des lieux de sortie et restitution des clés de l'ancien site",
        "J+30 : Mettre à jour le registre de sécurité, les affichages obligatoires et les consignes d'évacuation"
      ],
      vierge: [],
      offboarding: [
        {"text": "J-30 : Confirmer avec les RH et le manager le dernier jour et la personne qui reprend les dossiers", "detail": "Le motif du départ reste confidentiel, sauf si la personne choisit de le partager.", "owner": "OM"},
        {"text": "J-30 : Envoyer le rétroplanning du départ au manager et aux RH", "detail": "Qui fait quoi et quand, de l'annonce au lendemain du dernier jour.", "owner": "OM"},
        {"text": "J-30 : Vérifier les clauses du contrat (non-concurrence, préavis, etc.)", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-21 : Lancer la passation : dossiers en cours, contacts, outils, fichiers, échéances", "detail": "Trame à remplir avec la personne qui part et son manager, à transmettre à la personne qui reprend.", "owner": "Manager"},
        {"text": "J-15 : Annoncer le départ à l'équipe", "detail": "Texte validé par le manager et par la personne qui part. Ne mentionner que ce qu'elle accepte qu'on dise.", "owner": "Manager"},
        {"text": "J-15 : Prévenir l'extérieur (clients, prestataires) si besoin", "owner": "Manager"},
        {"text": "J-15 : Organiser la restitution du matériel (date, lieu, qui récupère)", "detail": "Récupérer avant le dernier jour, pas après. En télétravail : prévoir un enlèvement ou un colis prépayé. La fiche de la personne liste ce qu'elle détient encore.", "owner": "OM"},
        {"text": "J-10 : Préparer pour l'IT la liste des comptes et outils à couper, avec date et heure", "detail": "Date et heure validées par l'IT et le manager. Penser aux abonnements nominatifs et aux licences à libérer.", "owner": "OM"},
        {"text": "J-7 : Organiser le pot de départ selon les souhaits de la personne", "owner": "OM"},
        {"text": "J-7 : Envoyer le questionnaire de sortie (facultatif) ou planifier l'entretien de sortie", "detail": "Facultatif et bienveillant. Dans une petite équipe, des réponses « anonymes » restent reconnaissables.", "owner": "RH"},
        {"text": "J-5 : Préparer les documents de fin de contrat (certificat de travail, attestation France Travail, solde de tout compte)", "detail": "Aucun montant ni donnée de paie dans cet outil.", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-5 : Gérer la portabilité de la mutuelle, clôturer les titres-restaurant, avantages et épargne salariale", "owner": "RH", "skip": ["Freelance"]},
        {"text": "J-3 : Récupérer les notes de frais en attente", "owner": "Compta"},
        {"text": "Jour J : Récupérer ordinateur, téléphone, badge, clés et carte bancaire", "detail": "Passer chaque fiche Matériel et Accès en « Restitué » ou « En stock ».", "owner": "OM"},
        {"text": "Jour J : Couper les accès à l'heure prévue et libérer les licences", "owner": "IT"},
        {"text": "Jour J : Mot d'au revoir de l'équipe", "owner": "Manager"},
        {"text": "J+1 : Rediriger la boîte mail et mettre un message d'absence", "detail": "Durée selon la règle de l'entreprise.", "owner": "IT"},
        {"text": "J+3 : Réinitialiser la machine et lui donner une seconde vie (réattribution, reconditionnement, restitution au loueur)", "owner": "IT"},
        {"text": "J+7 : Mettre à jour l'organigramme, l'annuaire, les listes de diffusion et les groupes", "owner": "OM"},
        {"text": "J+7 : Proposer l'intégration au réseau Alumni", "owner": "RH"}
      ]
    };


    function getTemplateTasks(type) {
      const custom = state.config.rhTemplates && state.config.rhTemplates[type];
      return Array.isArray(custom) ? custom : (RH_TEMPLATES[type] || []);
    }

    let tplDraft = [];
    let tplCurrentType = 'onboarding';

    function openTemplatesModal(type) {
      if (isReadonly) return;
      const sel = document.getElementById('tplTypeSelect');
      if (type && RH_TEMPLATES[type]) sel.value = type;
      renderTemplateEditor();
      document.getElementById('templatesModal').classList.add('open');
    }

    function renderTemplateEditor() {
      tplCurrentType = document.getElementById('tplTypeSelect').value || 'onboarding';
      tplDraft = getTemplateTasks(tplCurrentType).map(item => typeof item === 'string' ? { text: item, detail: '' } : { ...item, text: item.text || '', detail: item.detail || '' });
      drawTemplateRows();
    }

    function syncTemplateDraft() {
      document.querySelectorAll('#tplRows .tpl-row').forEach((row, k) => {
        const t = tplDraft[k];
        if (!t) return;
        t.text = row.querySelector('[data-f="text"]').value.trim();
        t.detail = row.querySelector('[data-f="detail"]').value.trim();
        const ow = row.querySelector('[data-f="owner"]');
        if (ow) t.owner = ow.value;
        const of = row.querySelector('[data-f="offset"]');
        if (of) { const v = of.value.trim(); if (v === '') delete t.offset; else t.offset = Number(v); }
      });
    }

    let tplLastFocus = { k: -1, f: 'detail' };
    const TPL_CHARS = ['→', '—', '✓', '⚠️', '€', '«  »'];
    const TPL_EMOJIS = ['📋', '💻', '🔑', '📅', '🎉', '✅', '👤', '🏢', '🔒', '📞', '✉️', '🚀'];

    function insertInTpl(k, str, isBullet) {
      const rows = document.querySelectorAll('#tplRows .tpl-row');
      const row = rows[k];
      if (!row) return;
      const field = (tplLastFocus.k === k && tplLastFocus.f === 'text') ? 'text' : 'detail';
      const el = row.querySelector(`[data-f="${field}"]`);
      if (!el) return;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      let ins = str;
      if (isBullet) {
        const before = el.value.slice(0, start);
        ins = (start > 0 && !before.endsWith('\n')) ? '\n• ' : '• ';
      }
      el.value = el.value.slice(0, start) + ins + el.value.slice(end);
      const pos = start + ins.length - (str === '«  »' ? 2 : 0);
      el.focus();
      el.setSelectionRange(pos, pos);
      syncTemplateDraft();
    }

    function drawTemplateRows() {
      const box = document.getElementById('tplRows');
      box.innerHTML = tplDraft.length ? tplDraft.map((t, k) => `
        <div class="tpl-row" style="display:grid; gap:6px; padding:10px; border-radius:12px; background:var(--surface-2); border:1px solid var(--border);">
          <div style="display:flex; gap:6px; align-items:center;">
            <input type="text" class="form-control" data-f="text" value="${esc(t.text)}" onfocus="tplLastFocus={k:${k},f:'text'}" placeholder="Intitulé de l'étape…" style="flex:1;" />
            <button type="button" class="btn btn-secondary btn-sm" onclick="moveTemplateStep(${k}, -1)" title="Monter" ${k === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="moveTemplateStep(${k}, 1)" title="Descendre" ${k === tplDraft.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="btn btn-secondary btn-sm" style="color: var(--danger-t);" onclick="removeTemplateStep(${k})" title="Supprimer">×</button>
          </div>
          <textarea class="form-control" data-f="detail" rows="2" onfocus="tplLastFocus={k:${k},f:'detail'}" placeholder="Détail / précision (optionnel, sauts de ligne et puces acceptés)…" style="font-size:12.5px; min-height:54px;">${esc(t.detail)}</textarea>
          <div class="tpl-plan">
            <label class="be-f">Responsable<select class="form-control" data-f="owner"><option value="">—</option>${OWNERS.map(o => `<option ${o === t.owner ? 'selected' : ''}>${esc(o)}</option>`).join('')}${t.owner && !OWNERS.includes(t.owner) ? `<option selected>${esc(t.owner)}</option>` : ''}</select></label>
            <label class="be-f">Échéance en jours ${t.anchor === 'pe' ? '(par rapport à la fin de période d’essai)' : '(par rapport à la date de référence)'}<input type="number" step="1" class="form-control" data-f="offset" value="${hasOwnOffset(t) ? Number(t.offset) : ''}" placeholder="${esc(tplPlanHint(t))}" /></label>
          </div>
          ${Array.isArray(t.skip) && t.skip.length ? `<span class="item-sub">Retirée pour : ${esc(t.skip.join(', '))}</span>` : ''}
          <div class="tpl-toolbar">
            <button type="button" class="tpl-tool-btn" onclick="insertInTpl(${k}, '', true)" title="Ajouter une puce">• Puce</button>
            <button type="button" class="tpl-tool-btn" onclick="insertInTpl(${k}, String.fromCharCode(10))" title="Sauter à la ligne">↵ Ligne</button>
            ${TPL_CHARS.map(c => `<button type="button" class="tpl-tool-btn" onclick="insertInTpl(${k}, '${c}')" title="Insérer ${c}">${c}</button>`).join('')}
            ${TPL_EMOJIS.map(e => `<button type="button" class="tpl-tool-btn" onclick="insertInTpl(${k}, '${e}')" title="Insérer ${e}">${e}</button>`).join('')}
          </div>
        </div>`).join('') : '<p class="item-sub">Aucune étape dans ce modèle.</p>';
    }

    function addTemplateStep() {
      syncTemplateDraft();
      tplDraft.push({ text: '', detail: '' });
      drawTemplateRows();
      const rows = document.querySelectorAll('#tplRows .tpl-row');
      const last = rows[rows.length - 1];
      if (last) { last.scrollIntoView({ block: 'nearest' }); last.querySelector('[data-f="text"]').focus(); }
    }

    function removeTemplateStep(k) {
      syncTemplateDraft();
      tplDraft.splice(k, 1);
      drawTemplateRows();
    }

    function moveTemplateStep(k, delta) {
      syncTemplateDraft();
      const target = k + delta;
      if (target < 0 || target >= tplDraft.length) return;
      const [moved] = tplDraft.splice(k, 1);
      tplDraft.splice(target, 0, moved);
      drawTemplateRows();
    }

    async function resetTemplateType() {
      if (!(await askConfirm('Rétablir les étapes par défaut pour ce modèle ?', { okLabel: 'Réinitialiser' }))) return;
      if (state.config.rhTemplates) delete state.config.rhTemplates[tplCurrentType];
      renderTemplateEditor();
      saveState('Modèle de checklist réinitialisé');
      toast('Modèle rétabli par défaut');
    }

    function saveTemplateEditor() {
      syncTemplateDraft();
      const cleaned = tplDraft.filter(t => t.text).map(t => {
        const o = { text: t.text };
        if (t.detail) o.detail = t.detail;
        if (t.owner) o.owner = t.owner;
        if (hasOwnOffset(t)) o.offset = Number(t.offset);
        if (t.anchor) o.anchor = t.anchor;
        if (Array.isArray(t.skip) && t.skip.length) o.skip = t.skip;
        return Object.keys(o).length === 1 ? t.text : o;
      });
      state.config.rhTemplates = { ...(state.config.rhTemplates || {}), [tplCurrentType]: cleaned };
      closeModal('templatesModal');
      saveState('Modèle de checklist mis à jour');
      toast('Modèle enregistré');
    }

    function tplPlanHint(t) {
      const p = parseOffset(t.text);
      if (!p) return 'Vide : étape sans date';
      if (p.unit === 'm') return `Vide : ${p.offset > 0 ? '+' : ''}${p.offset} mois, lu dans l’intitulé`;
      return `Vide : ${p.offset > 0 ? '+' : ''}${p.offset} j, lu dans l’intitulé`;
    }

    function addCollabChecklist() {
      if (isReadonly) return;
      const nameInp = document.getElementById('newCollabName');
      const type = document.getElementById('newCollabType').value;
      const name = nameInp.value.trim();
      if (!name) { toast('Indiquer d’abord le nom du collaborateur ou du projet.'); nameInp.focus(); return; }
      const date = document.getElementById('newCollabDate').value;
      const isPerson = ['onboarding', 'offboarding'].includes(type);
      const contract = isPerson ? document.getElementById('newCollabContract').value : '';
      const all = getTemplateTasks(type);
      const kept = all.filter(item => !(contract && item && typeof item === 'object' && Array.isArray(item.skip) && item.skip.includes(contract)));
      const tasks = kept.map(item => typeof item === 'string'
        ? { id: newTaskId(), text: item, done: false, recurrence: 'once' }
        : { id: newTaskId(), text: item.text, detail: item.detail || '', owner: item.owner || '', ...(hasOwnOffset(item) ? { offset: Number(item.offset) } : {}), ...(item.anchor ? { anchor: item.anchor } : {}), done: false, recurrence: 'once' });
      const person = isPerson ? personForChecklist(name) : null;
      state.checklists.unshift({
        id: type + '_' + Date.now(),
        kind: type,
        title: `${CL_KINDS[type] || 'Checklist'} — ${person ? person.name : name}`,
        refDate: date || '',
        ...(contract ? { contract } : {}),
        ...(person ? { personId: person.id } : {}),
        tasks
      });
      nameInp.value = '';
      document.getElementById('newCollabDate').value = '';
      saveState(`Création de la checklist ${CL_KINDS[type] || ''} pour ${name} (${tasks.length} étapes)`);
      const removed = all.length - kept.length;
      const tips = [];
      if (removed) tips.push(`${plural(removed, 'étape retirée', 'étapes retirées')}, non applicable${removed > 1 ? 's' : ''} ${contract === 'Stage' ? 'à un stage' : 'à un freelance'} : à vérifier avec les RH`);
      if (!date && tasks.some(t => parseOffset(t.text) || hasOwnOffset(t))) tips.push(`indiquer la ${refLabel(type).toLowerCase()} sur la checklist pour dater les étapes`);
      if (tips.length) toast('Checklist créée · ' + tips.join(' · '), 5600);
    }

    async function deleteChecklist(cIdx) {
      if (isReadonly) return;
      const cl = state.checklists[cIdx];
      if (!(await askConfirm(`Supprimer la checklist « ${cl.title} » ?`, { okLabel: 'Supprimer' }))) return;
      state.checklists.splice(cIdx, 1);
      saveState(`Suppression de la checklist « ${cl.title} »`);
    }

    let draggedCheck = null;

    function dropCheckTask(e, cIdx, targetTIdx, el) {
      e.preventDefault();
      el.classList.remove('over');
      if (isReadonly || !draggedCheck) return;
      const { cIdx: srcCIdx, tIdx: srcTIdx } = draggedCheck;
      draggedCheck = null;
      if (srcCIdx !== cIdx || srcTIdx === targetTIdx) return;
      const tasks = state.checklists[cIdx].tasks;
      const [moved] = tasks.splice(srcTIdx, 1);
      tasks.splice(targetTIdx, 0, moved);
      saveState(`Réorganisation de « ${state.checklists[cIdx].title} »`);
    }

    function moveCheckTask(cIdx, tIdx, delta) {
      if (isReadonly) return;
      const tasks = state.checklists[cIdx].tasks;
      const target = tIdx + delta;
      if (target < 0 || target >= tasks.length) return;
      const [moved] = tasks.splice(tIdx, 1);
      tasks.splice(target, 0, moved);
      saveState(`Réorganisation de « ${state.checklists[cIdx].title} »`);
    }

    function renderChecklists() {
      const btn = document.getElementById('hideDoneCheckBtn');
      if (btn) {
        btn.textContent = hideDone ? 'Afficher tout' : 'Masquer ce qui est terminé';
        btn.classList.toggle('btn-primary', hideDone);
        btn.classList.toggle('btn-secondary', !hideDone);
      }
      const of = document.getElementById('ownerFilterSel');
      if (of) of.innerHTML = `<option value="">Tous les responsables</option>` + OWNERS.map(o => `<option value="${esc(o)}" ${o === ownerFilter ? 'selected' : ''}>Responsable : ${esc(o)}</option>`).join('');
      const grid = document.getElementById('checklistsGrid');
      const recLabels = { once: '', weekly: 'Chaque semaine', monthly: 'Chaque mois' };
      const dis = isReadonly ? 'disabled' : '';
      grid.innerHTML = state.checklists.map((cl, cIdx) => {
        const kind = checklistKind(cl);
        const done = cl.tasks.filter(isTaskDone).length;
        const pct = cl.tasks.length ? Math.round((done / cl.tasks.length) * 100) : 0;
        const visibleTasks = cl.tasks
          .map((t, tIdx) => ({ t, tIdx }))
          .filter(({ t }) => (!hideDone || !isTaskDone(t)) && (!ownerFilter || t.owner === ownerFilter));
        const isPerson = ['onboarding', 'offboarding'].includes(kind);
        const meta = `<div class="cl-meta">
            <label class="be-f">${esc(refLabel(kind))}<input type="date" class="form-control" value="${esc(cl.refDate || '')}" ${dis} onchange="setClField(${cIdx}, 'refDate', this.value)" /></label>
            ${kind === 'onboarding' ? `<label class="be-f">Fin de période d'essai<input type="date" class="form-control" value="${esc(cl.peDate || '')}" ${dis} onchange="setClField(${cIdx}, 'peDate', this.value)" /></label>` : ''}
            ${isPerson ? `<label class="be-f">Contrat<select class="form-control" ${dis} onchange="setClField(${cIdx}, 'contract', this.value)"><option value="">—</option>${CONTRACTS.map(c => `<option ${c === cl.contract ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
            ${isPerson ? personBtn(cl.personId, checklistPersonName(cl)) : ''}
        ${kind === 'onboarding' && !isReadonly ? `<button type="button" class="btn btn-primary btn-sm edit-only" onclick="omKitOpen(${cIdx})">📋 Kit d’accueil</button>` : ''}
          </div>`;
        return `
          <div class="card" id="cl-${cIdx}">
            <div class="section-head" style="margin-bottom:12px;">
              <div>
                <h2>${esc(cl.title)}</h2>
                <p>${done} sur ${cl.tasks.length} étapes complétées (${pct}%)</p>
              </div>
              <button type="button" class="btn btn-secondary btn-sm edit-only" style="color: var(--danger-t);" onclick="deleteChecklist(${cIdx})">Supprimer</button>
            </div>
            ${meta}
            ${cl.tasks.some(t => !isTaskDone(t)) ? offboardingBlock(cl) : ''}
            <div class="item-list" style="margin-bottom:14px;">
              ${visibleTasks.length ? visibleTasks.map(({ t, tIdx }) => {
                const d = isTaskDone(t);
                const rl = recLabels[t.recurrence || 'once'];
                const due = taskDue(cl, t);
                const dd = due ? daysUntil(due) : null;
                const dueBadge = due ? `<span class="due-badge ${!d && dd < 0 ? 'late' : !d && dd <= 7 ? 'soon' : ''}" title="Échéance">${formatDateFr(due)}</span>` : '';
                const owner = isReadonly
                  ? (t.owner ? `<span class="owner-badge">${esc(t.owner)}</span>` : '')
                  : `<select class="owner-sel" onchange="setTaskOwner(${cIdx}, ${tIdx}, this.value)" aria-label="Responsable de l'étape">${['', ...OWNERS].map(o => `<option value="${esc(o)}" ${o === (t.owner || '') ? 'selected' : ''}>${o ? esc(o) : 'Responsable…'}</option>`).join('')}${t.owner && !OWNERS.includes(t.owner) ? `<option selected>${esc(t.owner)}</option>` : ''}</select>`;
                return `
                  <div class="check-wrap" draggable="${!isReadonly}" ondragstart="draggedCheck={cIdx:${cIdx},tIdx:${tIdx}}; this.classList.add('dragging');" ondragend="this.classList.remove('dragging'); draggedCheck=null;" ondragover="if(draggedCheck && draggedCheck.cIdx===${cIdx}){event.preventDefault(); this.classList.add('over');}" ondragleave="this.classList.remove('over');" ondrop="dropCheckTask(event, ${cIdx}, ${tIdx}, this)">
                    <label class="check-item ${d ? 'done' : ''}">
                      <span class="drag-handle edit-only" title="Glisser pour réorganiser">⋮⋮</span>
                      <input type="checkbox" ${d ? 'checked' : ''} ${isReadonly ? 'disabled' : ''} onchange="toggleTask(${cIdx}, ${tIdx})" />
                      <span class="task-main"><span>${esc(t.text)}</span>${dueBadge || owner || isSnoozed(t) ? `<span class="task-meta">${dueBadge}${owner}${isSnoozed(t) ? `<span class="owner-badge">⏸️ jusqu'au ${formatDateFr(t.snoozeUntil)}</span>` : ''}</span>` : ''}</span>
                      <span class="task-actions">
                      ${rl ? `<span class="rec-badge">${rl}</span>` : ''}
                      ${!d ? pinBtn('t:' + t.id) : ''}
                      ${isReadonly ? '' : `<button type="button" class="mv-btn touch-only" onclick="event.preventDefault(); moveCheckTask(${cIdx}, ${tIdx}, -1)" aria-label="Monter l'étape" ${tIdx === 0 ? 'disabled' : ''}>↑</button><button type="button" class="mv-btn touch-only" onclick="event.preventDefault(); moveCheckTask(${cIdx}, ${tIdx}, 1)" aria-label="Descendre l'étape" ${tIdx === cl.tasks.length - 1 ? 'disabled' : ''}>↓</button>`}
                      ${t.detail ? `<button type="button" class="check-toggle" onclick="event.preventDefault(); const w=this.closest('.check-wrap'); w.classList.toggle('open'); this.textContent=w.classList.contains('open')?'▾':'▸';" title="Afficher les détails">▸</button>` : ''}
                      </span>
                    </label>
                    ${t.detail ? `<div class="check-detail">${esc(t.detail)}</div>` : ''}
                  </div>
                `;
              }).join('') : `<div class="item-sub">${ownerFilter ? 'Aucune étape pour ce responsable.' : 'Tout est terminé. 👌'}</div>`}
            </div>
            <div class="mini-add edit-only" style="flex-wrap:wrap;">
              <input type="text" class="form-control" id="newCheckText_${cIdx}" placeholder="Nouvelle étape (ex. « J-3 : … » pour la dater)" style="flex:1; min-width:200px;" />
              <select class="form-control" id="newCheckOwner_${cIdx}" style="max-width:150px;" aria-label="Responsable"><option value="">Responsable…</option>${OWNERS.map(o => `<option>${esc(o)}</option>`).join('')}</select>
              <select class="form-control" id="newCheckRec_${cIdx}" style="max-width:145px;">
                <option value="once">Ponctuelle</option>
                <option value="weekly">Chaque semaine</option>
                <option value="monthly">Chaque mois</option>
              </select>
              <button type="button" class="btn btn-secondary btn-sm" onclick="addChecklistTask(${cIdx})">Ajouter</button>
            </div>
          </div>
        `;
      }).join('') || '<div class="empty-state">Aucune checklist pour le moment.</div>';
    }

    function addChecklistTask(cIdx) {
      if (isReadonly) return;
      const inp = document.getElementById(`newCheckText_${cIdx}`);
      const rec = document.getElementById(`newCheckRec_${cIdx}`).value;
      const text = inp.value.trim();
      if (!text) return;
      const ownerSel = document.getElementById(`newCheckOwner_${cIdx}`);
      state.checklists[cIdx].tasks.push({ id: newTaskId(), text, owner: ownerSel ? ownerSel.value : '', done: false, recurrence: rec });
      inp.value = '';
      saveState(`Ajout dans « ${state.checklists[cIdx].title} » : ${text}`);
    }

    function toggleTask(cIdx, tIdx) {
      if (isReadonly) return renderChecklists();
      const task = state.checklists[cIdx].tasks[tIdx];
      const next = !isTaskDone(task);
      task.done = next;
      task.doneAt = next ? new Date().toISOString() : null;
      task.donePeriod = next ? periodKey(task.recurrence || 'once') : null;
      saveState(`Checklist « ${state.checklists[cIdx].title} » : ${task.text} (${next ? 'fait' : 'à faire'})`);
    }



    // Modals (Items)
    function openItemModal(type, id = null, prefill = null) {
      if (isReadonly && !id) return;
      document.getElementById('itemType').value = type;
      document.getElementById('itemId').value = id || '';
      document.getElementById('itemFieldset').disabled = isReadonly;

      const def = typeDef(type);
      let cats = [...catsOf(type)];
      let statuses = [...getStatuses(type)];

      // Garder la valeur d'une fiche existante même si elle n'est plus dans la liste
      const existing = id ? state.items.find(i => i.id === id) : null;
      const srcItem = existing || prefill;
      if (srcItem && srcItem.category && !cats.includes(srcItem.category)) cats.push(srcItem.category);
      if (srcItem && srcItem.status && !statuses.includes(srcItem.status)) statuses.push(srcItem.status);

      document.getElementById('itemCategory').innerHTML = cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      document.getElementById('itemStatus').innerHTML = statuses.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

      const showCollab = !!def.collab;
      document.getElementById('collabLabel').textContent = def.collab || 'Collaborateur (optionnel)';
      document.getElementById('demandesFields').style.display = type === 'demandes' ? 'block' : 'none';
      document.getElementById('expenseDateGroup').style.display = type === 'events' ? 'none' : 'block';
      document.getElementById('itemBudgetLine').innerHTML = `<option value="">Automatique</option>` + budgetLines().map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
      document.getElementById('collabGroup').style.display = showCollab ? 'block' : 'none';
      document.getElementById('urgencyGroup').style.display = def.urgency === false ? 'none' : 'block';
      document.getElementById('eventsFields').style.display = type === 'events' ? 'block' : 'none';
      document.getElementById('licencesFields').style.display = type === 'licences' ? 'block' : 'none';
      document.getElementById('adminFields').style.display = type === 'admin' ? 'block' : 'none';
      document.getElementById('noticeFields').style.display = def.notice ? 'block' : 'none';
      const hasBudget = def.budget !== false;
      document.getElementById('costGroup').style.display = hasBudget ? 'block' : 'none';
      document.getElementById('budgetFields').style.display = hasBudget ? 'block' : 'none';
      document.getElementById('itemCostPeriod').style.display = def.recurring ? 'block' : 'none';
      document.getElementById('expenseDateLabel').textContent = def.recurring ? 'Date de la dépense / 1ʳᵉ échéance' : 'Date de la dépense';
      document.getElementById('addEventTemplateTasksBtn').style.display = type === 'events' ? 'inline-flex' : 'none';
      document.getElementById('modalLinksLabel').textContent = type === 'procedures' ? 'Lien vers la procédure (Drive, Notion…)' : type === 'events' ? 'Liens utiles (devis, facture, visuel, doc…)' : 'Liens utiles (facture, contrat, ticket…)';
      const hint = document.getElementById('typeHint');
      hint.textContent = def.desc || '';
      hint.style.display = def.desc && !id ? 'block' : 'none';
      document.getElementById('offersBox').style.display = def.offers ? 'block' : 'none';
      const sites = sitesList();
      document.getElementById('siteGroup').style.display = sites.length ? 'block' : 'none';
      document.getElementById('itemSite').innerHTML = `<option value="">Groupe / tous les sites</option>` + sites.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');

      document.getElementById('itemName').placeholder = (def.ph || [])[0] || '';
      document.getElementById('itemNotes').placeholder = (def.ph || [])[1] || '';
      const ex = COST_EX[type] || COST_EX._;
      document.getElementById('itemCost').placeholder = 'Ex : ' + ex[0];
      document.getElementById('itemInvoiceNote').placeholder = 'Ex : ' + ex[1];
      document.getElementById('costLabel').textContent = ex[2] || 'Montant / Coût';
      document.getElementById('offPrice').placeholder = 'Prix ' + mainSym();
      document.querySelector('#eventsFields label[data-cur]') && (document.querySelector('#eventsFields label[data-cur]').textContent = `Budget prévu (${mainSym()})`);
      fillCollabField('', '');

      const delBtn = document.getElementById('deleteItemBtn');
      const addAnotherBtn = document.getElementById('saveAndAddAnotherBtn');
      const statusEl = document.getElementById('itemStatus');
      const syncBlocked = () => {
        document.getElementById('blockedFields').style.display = statusEl.value === 'Bloqué' ? 'block' : 'none';
      };
      statusEl.onchange = syncBlocked;

      const dupBtn = document.getElementById('dupBtn'), dupYearBtn = document.getElementById('dupYearBtn');
      dupBtn.style.display = 'none';
      dupYearBtn.style.display = 'none';
      if (id || prefill) {
        const item = id ? existing : prefill;
        if (!item) return;
        if (prefill) document.getElementById('itemForm').reset();
        document.getElementById('itemType').value = type;
        document.getElementById('itemId').value = id || '';
        document.getElementById('itemModalTitle').textContent = prefill ? 'Nouvelle fiche (copie à vérifier)' : isReadonly ? 'Détail de la fiche' : 'Modifier la fiche';
        fillCollabField(item.collabId, item.collab);
        document.getElementById('itemName').value = item.name;
        document.getElementById('itemCategory').value = item.category;
        statusEl.value = item.status;
        document.getElementById('itemBlockedBy').value = item.blockedBy || '';
        document.getElementById('itemBlockedNote').value = item.blockedNote || '';
        document.getElementById('itemUrgency').value = item.urgency || 'none';
        document.getElementById('itemEventDate').value = item.eventDate || '';
        document.getElementById('itemEventLocation').value = item.eventLocation || '';
        document.getElementById('itemEventParticipants').value = item.eventParticipants || '';
        document.getElementById('itemEventInviteStatus').value = item.eventInviteStatus || '';
        document.getElementById('itemEventBudget').value = item.eventBudget || '';
        document.getElementById('itemLicDueDate').value = item.licDueDate || '';
        document.getElementById('itemLicRenewalType').value = item.licRenewalType || '';
        document.getElementById('itemDueDate').value = item.dueDate || '';
        document.getElementById('itemRenewalType').value = item.renewalType || '';
        document.getElementById('itemContact').value = item.contact || '';
        document.getElementById('itemNoticeValue').value = item.noticeValue || '';
        document.getElementById('itemLocation').value = item.location || '';
        document.getElementById('itemProvider').value = item.provider || '';
        document.getElementById('itemExpenseDate').value = item.expenseDate || '';
        document.getElementById('itemInvoiceStatus').value = item.invoiceStatus || '';
        document.getElementById('itemBudgetLine').value = budgetLines().some(l => l.id === item.budgetLine) ? item.budgetLine : '';
        document.getElementById('itemNoticeUnit').value = item.noticeUnit || 'mois';
        document.getElementById('itemCostPeriod').value = item.costPeriod || 'Ponctuel';
        document.getElementById('itemCost').value = item.cost || '';
        document.getElementById('itemCurrency').value = itemCur(item);
        document.getElementById('itemNotes').value = item.notes || '';
        document.getElementById('itemInvoiceNote').value = item.invoiceNote || '';
        if (item.site && !sites.includes(item.site)) document.getElementById('itemSite').insertAdjacentHTML('beforeend', `<option value="${esc(item.site)}">${esc(item.site)}</option>`);
        document.getElementById('itemSite').value = item.site || '';
        modalOffers = (item.offers || []).map(o => ({ ...o }));
        modalRetained = typeof item.retained === 'number' ? item.retained : -1;
        modalTasks = (item.tasks || []).map(t => ({ ...t }));
        modalLinks = (item.links || []).map(l => ({ ...l }));
        delBtn.style.display = id ? 'inline-flex' : 'none';
        addAnotherBtn.style.display = 'none';
        if (id) {
          const hasDates = ['eventDate', 'dueDate', 'licDueDate', 'expenseDate'].some(k => item[k]) || (def.fields || []).some(f => f.type === 'date' && xv(item, f.k));
          dupBtn.style.display = 'inline-flex';
          dupYearBtn.style.display = hasDates ? 'inline-flex' : 'none';
          dupBtn.onclick = () => duplicateItem(id, false);
          dupYearBtn.onclick = () => duplicateItem(id, true);
        }
        delBtn.onclick = async () => {
          if (!(await askConfirm(`Supprimer « ${item.name} » ? Cette action est définitive.`, { okLabel: 'Supprimer' }))) return;
          state.items = state.items.filter(i => i.id !== id);
          closeModal('itemModal');
          saveState(`Suppression de « ${item.name} »`);
        };
      } else {
        document.getElementById('itemModalTitle').textContent = 'Nouvelle fiche';
        document.getElementById('itemForm').reset();
        document.getElementById('itemType').value = type;
        modalTasks = [];
        modalLinks = [];
        modalOffers = [];
        modalRetained = -1;
        if (siteFilter && sites.includes(siteFilter)) document.getElementById('itemSite').value = siteFilter;
        if (def.defaultStatus && statuses.includes(def.defaultStatus)) statusEl.value = def.defaultStatus;
        document.getElementById('itemCurrency').value = mainCur();
        delBtn.style.display = 'none';
        addAnotherBtn.style.display = def.addAnother ? 'inline-flex' : 'none';
      }
      renderGenericFields(type, id ? existing : prefill);
      applyFieldMode(type, !id && !prefill);
      renderOffers();
      syncBlocked();
      renderModalExtras();
      renderItemLinked(type, id);
      document.getElementById('itemModal').classList.add('open');
      checkDuplicate();
      updateBudgetExplain();
    }

    function renderModalExtras() {
      document.getElementById('modalTasksList').innerHTML = modalTasks.map((t, idx) => `
        <div class="mini-row">
          <input type="checkbox" ${t.done ? 'checked' : ''} onchange="modalTasks[${idx}].done=this.checked; renderModalExtras();" />
          <span class="${t.done ? 'done' : ''}">${esc(t.text)}</span>
          <button type="button" class="rm-btn edit-only" onclick="modalTasks.splice(${idx},1); renderModalExtras();">×</button>
        </div>
      `).join('');

      document.getElementById('modalLinksList').innerHTML = modalLinks.map((l, idx) => `
        <div class="mini-row">
          <a href="${/^https?:\/\//i.test(l.url || '') ? esc(l.url) : '#'}" target="_blank" rel="noopener" style="color: var(--accent-t); text-decoration:underline;">${esc(l.label || l.url)}</a>
          <button type="button" class="rm-btn edit-only" onclick="modalLinks.splice(${idx},1); renderModalExtras();">×</button>
        </div>
      `).join('');
    }


    function addEventTemplateTasks() {
      const defaults = [
        'Réserver le lieu / la salle',
        'Envoyer l’invitation agenda',
        'Commander le traiteur / matériel',
        'Faire une relance J-2',
        'Débriefer et partager les photos'
      ];
      defaults.forEach(text => {
        if (!modalTasks.some(t => t.text === text)) {
          modalTasks.push({ text, done: false });
        }
      });
      renderModalExtras();
    }

    function addModalTask() {
      const inp = document.getElementById('newModalTask');
      const text = inp.value.trim();
      if (!text) return;
      modalTasks.push({ text, done: false });
      inp.value = '';
      renderModalExtras();
    }

    function addModalLink() {
      const lab = document.getElementById('newModalLinkLabel');
      const url = document.getElementById('newModalLinkUrl');
      if (!url.value.trim().startsWith('http')) return;
      modalLinks.push({ label: lab.value.trim() || url.value.trim(), url: url.value.trim() });
      lab.value = '';
      url.value = '';
      renderModalExtras();
    }

    function buildItemPayload() {
      const id = document.getElementById('itemId').value;
      const type = document.getElementById('itemType').value;
      return {
        id: id ? Number(id) : Date.now(),
        type,
        ...(() => { const c = collabFieldValue(); return { collab: c.name, collabId: c.id }; })(),
        name: document.getElementById('itemName').value.trim(),
        category: document.getElementById('itemCategory').value,
        status: document.getElementById('itemStatus').value,
        blockedBy: document.getElementById('itemStatus').value === 'Bloqué' ? document.getElementById('itemBlockedBy').value : '',
        blockedNote: document.getElementById('itemStatus').value === 'Bloqué' ? document.getElementById('itemBlockedNote').value.trim() : '',
        relance: document.getElementById('itemStatus').value === 'Bloqué' ? document.getElementById('itemRelance').value : '',
        relanceChannel: document.getElementById('itemStatus').value === 'Bloqué' ? document.getElementById('itemRelanceCh').value : '',
        relanceLog: ((state.items.find(x => x.id === (id ? Number(id) : -1)) || {}).relanceLog) || [],
        archived: document.getElementById('itemArchived').checked,
        eventDate: type === 'events' ? document.getElementById('itemEventDate').value : '',
        eventLocation: type === 'events' ? document.getElementById('itemEventLocation').value.trim() : '',
        eventParticipants: type === 'events' && document.getElementById('itemEventParticipants').value ? parseInt(document.getElementById('itemEventParticipants').value, 10) : null,
        eventInviteStatus: type === 'events' ? document.getElementById('itemEventInviteStatus').value : '',
        eventBudget: type === 'events' && document.getElementById('itemEventBudget').value ? parseFloat(document.getElementById('itemEventBudget').value) : null,
        licDueDate: type === 'licences' ? document.getElementById('itemLicDueDate').value : '',
        licRenewalType: type === 'licences' ? document.getElementById('itemLicRenewalType').value : '',
        dueDate: type === 'admin' ? document.getElementById('itemDueDate').value : '',
        renewalType: type === 'admin' ? document.getElementById('itemRenewalType').value : '',
        contact: type === 'admin' ? document.getElementById('itemContact').value.trim() : '',
        noticeValue: typeDef(type).notice && document.getElementById('itemNoticeValue').value ? parseInt(document.getElementById('itemNoticeValue').value, 10) : null,
        noticeUnit: typeDef(type).notice ? document.getElementById('itemNoticeUnit').value : '',
        location: type === 'demandes' ? document.getElementById('itemLocation').value.trim() : '',
        provider: type === 'demandes' ? document.getElementById('itemProvider').value.trim() : '',
        expenseDate: type !== 'events' ? document.getElementById('itemExpenseDate').value : '',
        invoiceStatus: typeDef(type).budget === false ? '' : document.getElementById('itemInvoiceStatus').value,
        invoiceNote: document.getElementById('itemInvoiceNote').value.trim(),
        site: document.getElementById('itemSite').value,
        x: collectGenericFields(type),
        offers: typeDef(type).offers ? modalOffers : [],
        retained: typeDef(type).offers ? modalRetained : -1,
        budgetLine: document.getElementById('itemBudgetLine').value,
        costPeriod: typeDef(type).recurring ? document.getElementById('itemCostPeriod').value : 'Ponctuel',
        urgency: typeDef(type).urgency === false ? 'none' : document.getElementById('itemUrgency').value,
        cost: typeDef(type).budget !== false && document.getElementById('itemCost').value ? parseFloat(document.getElementById('itemCost').value) : null,
        currency: document.getElementById('itemCurrency').value || mainCur(),
        notes: document.getElementById('itemNotes').value.trim(),
        tasks: modalTasks,
        links: modalLinks
      };
    }

    function saveItemAndAddAnother() {
      if (isReadonly) return;
      const form = document.getElementById('itemForm');
      if (!form.reportValidity()) return;
      const payload = buildItemPayload();
      resolveNewPerson(payload);
      const nowIso = new Date().toISOString();
      Object.assign(payload, { createdAt: nowIso, updatedAt: nowIso, statusChangedAt: nowIso });
      state.items.unshift(payload);
      saveState(`Ajout de « ${payload.name} »`);
      const keptCollab = payload.collab;
      const keptType = payload.type;
      form.reset();
      document.getElementById('itemType').value = keptType;
      document.getElementById('itemId').value = '';
      fillCollabField(payload.collabId, payload.collab);
      document.getElementById('itemSite').value = payload.site || '';
      modalTasks = [];
      modalLinks = [];
      modalOffers = [];
      modalRetained = -1;
      renderGenericFields(keptType, null);
      renderModalExtras();
      document.getElementById('itemName').focus();
    }

    document.getElementById('itemForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (isReadonly) return closeModal('itemModal');
      const id = document.getElementById('itemId').value;
      const payload = buildItemPayload();
      resolveNewPerson(payload);

      const nowIso = new Date().toISOString();
      if (id) {
        const idx = state.items.findIndex(i => i.id === Number(id));
        const old = state.items[idx] || {};
        payload.createdAt = old.createdAt || nowIso;
        payload.updatedAt = nowIso;
        payload.statusChangedAt = old.status !== payload.status ? nowIso : (old.statusChangedAt || null);
        const linked = propagateRename(payload.type, old.name, payload.name);
        if (linked) setTimeout(() => toast(`${linked} fiche${linked > 1 ? 's' : ''} liée${linked > 1 ? 's' : ''} mise${linked > 1 ? 's' : ''} à jour`), 50);
        payload.invoiceUpdatedAt = (old.invoiceStatus || '') !== (payload.invoiceStatus || '') ? nowIso : (old.invoiceUpdatedAt || null);
        state.items[idx] = payload;
        saveState(`Modification de « ${payload.name} »`);
      } else {
        Object.assign(payload, { createdAt: nowIso, updatedAt: nowIso, statusChangedAt: nowIso, invoiceUpdatedAt: payload.invoiceStatus ? nowIso : null });
        state.items.unshift(payload);
        saveState(`Ajout de « ${payload.name} »`);
      }
      closeModal('itemModal');
    });

    // Customize Modal
    document.getElementById('openCustomizeBtn').addEventListener('click', () => {
      document.getElementById('cfgTitle').value = state.config.title || '';
      document.getElementById('cfgFirstName').value = state.config.firstName || '';
      syncPhotoPreview();
      document.getElementById('cfgSubtitle').value = state.config.subtitle || '';
      document.getElementById('cfgSites').value = sitesList().join(', ');
      document.getElementById('cfgCatsBox').innerHTML = Object.entries(TYPES).filter(([t]) => moduleOn(t)).map(([t, d]) => `
        <div class="form-group">
          <label>${esc(d.full)}</label>
          <input type="text" class="form-control" data-cat="${t}" value="${esc(catsOf(t).join(', '))}" />
        </div>`).join('');
      const c = state.config.colors || { accent: '#190bd5', accent2: '#190bd5', accent3: '#190bd5' };
      document.getElementById('cfgColor1').value = c.accent;
      document.getElementById('cfgCurrency').value = mainCur();
      document.getElementById('cfgColor2').value = c.accent2;
      document.getElementById('cfgColor3').value = c.accent3;
      document.getElementById('customizeModal').classList.add('open');
    });

    document.getElementById('customizeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const splitCats = (elId, fallback) => {
        const v = document.getElementById(elId).value.split(',').map(x => x.trim()).filter(Boolean);
        return v.length ? v : fallback;
      };
      state.config.title = document.getElementById('cfgTitle').value.trim() || defaultData.config.title;
      state.config.firstName = document.getElementById('cfgFirstName').value.trim();
      state.config.subtitle = document.getElementById('cfgSubtitle').value.trim();
      state.config.currency = document.getElementById('cfgCurrency').value;
      document.querySelectorAll('#cfgCatsBox [data-cat]').forEach(inp => {
        const t = inp.dataset.cat;
        const v = inp.value.split(',').map(x => x.trim()).filter(Boolean);
        state.config[catKeyOf(t)] = v.length ? v : (typeDef(t).cats || defaultData.config[catKeyOf(t)] || ['Autre']);
      });
      const oldSites = sitesList();
      state.config.sites = [...new Set(document.getElementById('cfgSites').value.split(',').map(x => x.trim()).filter(Boolean))];
      applySiteChanges(oldSites, state.config.sites);
      state.config.colors = {
        accent: document.getElementById('cfgColor1').value,
        accent2: document.getElementById('cfgColor2').value,
        accent3: document.getElementById('cfgColor3').value
      };
      closeModal('customizeModal');
      saveState('Paramètres personnalisés mis à jour');
    });



    async function exportAllData() {
      const ok = await saveFile(`carnet-de-bord-om-sauvegarde-${toDateStr(new Date())}.json`, JSON.stringify(state, null, 2), 'application/json');
      if (!ok || IS_READER) return;
      state.meta = { ...(state.meta || {}), lastExportAt: new Date().toISOString(), changes: 0 };
      saveState(null, { noCount: true });
      toast('Sauvegarde exportée');
    }

    function importAllData(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !parsed.config || !Array.isArray(parsed.items)) {
            toast('Fichier de sauvegarde invalide.');
            return;
          }
          const doImport = () => {
            state = normalizeState(parsed);
            state.meta = { ...(state.meta || {}), changes: 0 };
            saveState('Importation d’une sauvegarde', { noCount: true });
            toast('Données restaurées');
          };
          const hasData = state.items.length || state.checklists.some(c => c.tasks.length);
          if (!hasData) return doImport();
          askConfirm(`Remplacer les données actuelles par celles du fichier (${parsed.items.length} fiches) ?`, { okLabel: 'Remplacer' })
            .then(ok => { if (ok) doImport(); });
        } catch (err) {
          toast('Impossible de lire ce fichier JSON.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    }

    async function resetAllData() {
      const where = HOSTED && remote.owner ? 'toutes les données (sur tous les appareils)' : 'toutes les données enregistrées dans ce navigateur';
      if (!(await askConfirm(`Effacer définitivement ${where} ? Penser à exporter une sauvegarde avant.`, { okLabel: 'Tout effacer' }))) return;
      store.remove(STORAGE_KEY);
      store.remove('office_ops_view');
      store.remove('office_ops_hide_done');
      const liveShare = state.config.liveShare;
      state = normalizeState(null);
      hideDone = false;
      viewMode = 'list';
      if (liveShare && liveShare.enabled) await disableLiveShare(true);
      saveState('Réinitialisation des données');
    }

    // Partage : génère un fichier HTML autonome, en lecture seule, avec un instantané filtré des données
    function readShareOptions() {
      return {
        sections: [...document.querySelectorAll('.share-section:checked')].map(c => c.value),
        checklists: document.getElementById('shareChecklists').checked,
        costs: document.getElementById('shareCosts').checked,
        notes: document.getElementById('shareNotes').checked
      };
    }

    function openShareModal() {
      document.getElementById('shareSections').innerHTML = Object.entries(TYPES).filter(([t]) => moduleOn(t)).map(([t, d]) =>
        `<label class="share-opt"><input type="checkbox" class="share-section" value="${t}" checked /> ${esc(d.full)}</label>`).join('');
      const live = state.config.liveShare;
      if (live && live.enabled) {
        document.querySelectorAll('.share-section').forEach(c => { c.checked = (live.sections || []).includes(c.value); });
        document.getElementById('shareChecklists').checked = !!live.checklists;
        document.getElementById('shareCosts').checked = !!live.costs;
        document.getElementById('shareNotes').checked = !!live.notes;
      }
      renderLiveShareBox();
      document.getElementById('shareModal').classList.add('open');
    }

    function buildSharedState(opts) {
      const s = JSON.parse(JSON.stringify(state));
      s.logs = [];
      s.items = s.items
        .filter(i => opts.sections.includes(i.type) && moduleOn(i.type))
        .map(i => {
          if (!opts.costs) { i.cost = null; i.eventBudget = null; i.costPeriod = 'Ponctuel'; }
          if (!opts.notes) { i.notes = ''; i.contact = ''; i.blockedNote = ''; i.links = []; i.provider = ''; }
          if (!opts.costs) { i.invoiceStatus = ''; i.budgetLine = ''; i.invoiceNote = ''; }
          const fields = typeDef(i.type).fields || [];
          i.x = i.x || {};
          fields.forEach(f => {
            if ((f.private && !opts.notes) || (f.money && !opts.costs)) delete i.x[f.k];
          });
          if (!opts.costs && i.offers) i.offers = i.offers.map(o => ({ ...o, price: '' }));
          if (!opts.notes && i.offers) i.offers = i.offers.map(o => ({ ...o, note: '' }));
          return i;
        });
      if (!opts.checklists) s.checklists = [];
      const usedPeople = new Set([...s.items.map(i => i.collabId), ...s.checklists.map(c => c.personId)].filter(Boolean));
      s.config.people = (s.config.people || []).filter(p => usedPeople.has(p.id));
      // Rien de personnel ni de réglage interne dans la vue lecteur
      s.config.heroPhoto = '';
      s.config.firstName = '';
      delete s.config.liveShare;
      delete s.config.rhTemplates;
      s.meta = state.meta && state.meta.demo ? { demo: true } : {};
      // Montants décochés : les budgets disparaissent aussi des données du fichier, pas seulement de l'affichage
      if (!opts.costs) {
        s.config.budgets = (s.config.budgets || []).map(b => ({ ...b, code: '', amount: 0, quarters: [0, 0, 0, 0], months: Array(12).fill(0) }));
        s.config.budgetCarry = [];
        s.config.budgetDismiss = [];
      }
      return s;
    }

    async function generateReaderFile() {
      const opts = readShareOptions();
      if (!opts.sections.length && !opts.checklists) {
        toast('Cocher au moins une rubrique à inclure.');
        return;
      }
      const payload = { generatedAt: new Date().toISOString(), options: opts, state: buildSharedState(opts) };

      const clone = document.documentElement.cloneNode(true);
      clone.removeAttribute('data-theme');
      clone.removeAttribute('style');
      const body = clone.querySelector('body');
      body.className = '';
      clone.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
      // On ne garde que les scripts de l'outil (pas ceux qu'un hébergeur aurait pu injecter)
      clone.querySelectorAll('script:not([data-app])').forEach(sc => sc.remove());
      clone.querySelectorAll('.list-tools').forEach(el => el.remove());
      ['toastWrap', 'searchResults', 'calGrid', 'calList', 'calLegend', 'noticeArea', 'demandesList', 'invoicesList', 'budgetRows', 'budgetLegend', 'budgetEditRows', 'genericPanels', 'spaceNav', 'bottomNav', 'subNav', 'renewList', 'renewYears', 'siteCostRows', 'modulesBody', 'cfgCatsBox', 'shareSections', 'genericFields', 'offersList', 'outsideTypes', 'outsideList', 'clSummaryList', 'csvType', 'horizonCols', 'dupWarn', 'monthAlerts', 'monthRows', 'budgetExplain'].forEach(elId => { const el = clone.querySelector('#' + elId); if (el) el.innerHTML = ''; });
      const pill = clone.querySelector('#syncPill'); if (pill) { pill.textContent = ''; pill.className = 'sync-pill'; }
      const rt = clone.querySelector('#recapText'); if (rt) rt.textContent = '';
      ['kpiGrid', 'urgentList', 'flotteList', 'licencesList', 'locauxList', 'eventsList', 'adminList', 'checklistsGrid', 'heroRail', 'collabSuggestions', 'modalTasksList', 'modalLinksList']
        .forEach(elId => { const el = clone.querySelector('#' + elId); if (el) el.innerHTML = ''; });
      clone.querySelectorAll('input:not([type="checkbox"]):not([type="hidden"]), textarea').forEach(el => el.removeAttribute('value'));
      // Les « < » sont encodés pour que le JSON ne puisse pas fermer la balise <script>
      clone.querySelector('#snapshotData').textContent = JSON.stringify(payload).replace(/</g, '\\u003c');

      const html = '<!DOCTYPE html>\n' + clone.outerHTML;
      const ok = await saveFile(`carnet-de-bord-om-lecture-seule-${toDateStr(new Date())}.html`, html, 'text/html');
      if (ok) closeModal('shareModal');
    }


    // =====================================================================
    // Bandeaux d'information (sauvegarde, synchro, lecteur sans données)
    // =====================================================================
    function daysSince(iso) {
      return Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
    }

    function renderNotices() {
      const area = document.getElementById('noticeArea');
      const info = document.getElementById('lastExportInfo');
      const last = state.meta && state.meta.lastExportAt;
      renderAutoSave();
      if (info) info.textContent = remote.owner ? 'Sur la page en ligne, tout est déjà sauvegardé automatiquement.' : (last ? `Dernier export : ${daysSince(last) === 0 ? "aujourd'hui" : 'il y a ' + daysSince(last) + ' j'}${unsavedCount() ? ' · ' + unsavedCount() + ' modification(s) depuis' : ''}.` : 'Aucun export pour le moment.');
      let html = '';
      if (IS_READER && SNAPSHOT && SNAPSHOT.empty) {
        html = `<div class="notice-bar info"><span>Rien n'est partagé pour le moment. Le partage en direct n'est pas encore activé.</span></div>`;
      } else if (!IS_READER && !remote.owner && !IS_DEMO) {
        const hasData = state.items.length || state.checklists.some(c => c.tasks.length);
        const changes = unsavedCount();
        const show = hasData && !AUTO.handle && (!last || changes >= 10 || (changes > 0 && daysSince(last) >= 14));
        if (show) {
          const when = last ? (daysSince(last) === 0 ? "aujourd'hui" : 'il y a ' + daysSince(last) + ' j') : '';
          html = `<div class="notice-bar"><span>💾 ${last ? `${changes} modification${changes > 1 ? 's' : ''} depuis la dernière sauvegarde (${when}).` : "Aucune sauvegarde exportée pour le moment."} Les données ne sont stockées que dans ce navigateur.</span><button type="button" class="btn btn-primary btn-sm" onclick="exportAllData()">Exporter maintenant</button></div>`;
        }
      } else if (HOSTED && remote.owner && remote.ready && !state.items.length && !state.checklists.some(c => c.tasks.length)) {
        html = `<div class="notice-bar info"><span>Bienvenue dans la version en ligne. Pour récupérer les données, exporter une sauvegarde depuis la version fichier (Paramètres → Exporter), puis l'importer ici.</span><label class="btn btn-primary btn-sm" style="cursor:pointer;">Importer une sauvegarde<input type="file" accept=".json" style="display:none;" onchange="importAllData(event)" /></label></div>`;
      }
      const orphans = !IS_READER && !isReadonly ? orphanSites() : [];
      if (orphans.length) {
        const sites = sitesList();
        html += orphans.map(o => `<div class="notice-bar"><span>🏢 Des fiches sont rattachées au site « ${esc(o)} », qui n'est plus dans la liste des sites.</span>
          <select class="form-control inv-select" onchange="if(this.value!=='_') reassignSite(${esc(JSON.stringify(o))}, this.value)">
            <option value="_">Les rattacher à…</option>${sites.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}<option value="">Tout le groupe</option>
          </select></div>`).join('');
      }
      html += monthAlerts().map(monthAlertHtml).join('');
      area.innerHTML = autoNoticeHtml() + setupCardHtml() + firstStepsHtml() + html;
    }

    // =====================================================================
    // Calendrier
    // =====================================================================
    const CAL_KINDS = {
      notice: { label: 'Limite de préavis', color: '#ef4444' },
      due: { label: 'Échéance (contrat, bail…)', color: '#10B981' },
      lic: { label: 'Renouvellement licence', color: '#7C3AED' },
      event: { label: 'Événement / diffusion', color: '#F2994A' },
      check: { label: 'Contrôle, revue ou démarche', color: '#0EA5E9' },
      renew: { label: 'Renouvellement matériel', color: '#E11D74' },
      move: { label: 'Mouvement de stock', color: '#64748B' },
      step: { label: 'Étape de checklist', color: '#14B8A6' }
    };
    function entryOpen(e) { return e.cIdx != null ? `openChecklist(${Number(e.cIdx)})` : `openItemModal('${e.item.type}', ${Number(e.item.id)})`; }
    let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
    let calSelDay = null;

    function calendarEntries() {
      const out = [];
      visibleItems().forEach(i => {
        if (isItemClosed(i)) return;
        if (i.type === 'events' && i.eventDate) out.push({ date: i.eventDate, kind: 'event', label: i.name, item: i });
        const due = dueOf(i);
        if (due) out.push({ date: due, kind: i.type === 'licences' ? 'lic' : 'due', label: i.name, item: i });
        moduleDates(i).forEach(e => out.push({ date: e.date, kind: e.kind, label: `${e.label} · ${i.name}`, item: i }));
        const nd = noticeDeadline(i);
        if (nd) out.push({ date: nd, kind: 'notice', label: 'Résilier · ' + i.name, item: i });
      });
      if (tabVisible('checklists')) state.checklists.forEach((cl, cIdx) => (cl.tasks || []).forEach(t => {
        if (isTaskDone(t)) return;
        const due = taskDue(cl, t);
        if (due) out.push({ date: due, kind: 'step', label: `${t.text} · ${cl.title}`, cIdx, item: { id: 't:' + t.id, type: '_cl', name: `${t.text} (${cl.title})`, status: t.owner ? 'Responsable : ' + t.owner : 'À faire', site: '' } });
      }));
      return out.sort((a, b) => a.date.localeCompare(b.date));
    }

    function shiftCalendar(delta) {
      if (delta === 0) { const d = new Date(); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
      else calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + delta, 1);
      calSelDay = null;
      renderCalendar();
    }

    function selectCalDay(dayStr) {
      calSelDay = calSelDay === dayStr ? null : dayStr;
      renderCalendar();
    }

    function renderCalendar() {
      const grid = document.getElementById('calGrid');
      if (!grid) return;
      const entries = calendarEntries();
      const byDay = {};
      entries.forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
      const y = calMonth.getFullYear(), m = calMonth.getMonth();
      document.getElementById('calTitle').textContent = calMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      const first = new Date(y, m, 1);
      const start = new Date(first);
      start.setDate(1 - ((first.getDay() + 6) % 7));
      const last = new Date(y, m + 1, 0);
      const end = new Date(last);
      end.setDate(last.getDate() + (6 - ((last.getDay() + 6) % 7)));
      const today = toDateStr(new Date());
      let html = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => `<div class="cal-dow">${d}</div>`).join('');
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const ds = toDateStr(d);
        const list = byDay[ds] || [];
        const cls = ['cal-day', d.getMonth() !== m ? 'out' : '', ds === today ? 'today' : '', ds === calSelDay ? 'sel' : ''].join(' ');
        html += `<div class="${cls}" onclick="selectCalDay('${ds}')">
          <span class="cal-num">${d.getDate()}</span>
          ${list.slice(0, 3).map(e => `<span class="cal-ev" style="background:${CAL_KINDS[e.kind].color}" title="${esc(CAL_KINDS[e.kind].label + ' · ' + e.label)}" onclick="event.stopPropagation(); ${entryOpen(e)}">${esc(e.label)}</span>`).join('')}
          ${list.length > 3 ? `<span class="cal-more">+${list.length - 3}</span>` : ''}
          ${list.length ? `<span class="cal-dots">${list.slice(0, 6).map(e => `<i style="background:${CAL_KINDS[e.kind].color}"></i>`).join('')}</span>` : ''}
        </div>`;
      }
      grid.innerHTML = html;
      document.getElementById('calLegend').innerHTML = Object.values(CAL_KINDS).map(k => `<span><i style="background:${k.color}"></i>${k.label}</span>`).join('');

      const monthPrefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      const shown = calSelDay ? (byDay[calSelDay] || []) : entries.filter(e => e.date.startsWith(monthPrefix));
      document.getElementById('calListTitle').textContent = calSelDay ? formatDateFr(calSelDay) : 'Ce mois-ci';
      document.getElementById('calClearDay').style.display = calSelDay ? '' : 'none';
      document.getElementById('calList').innerHTML = shown.length ? shown.map(e => `
        <div class="item-row clickable" onclick="${entryOpen(e)}">
          <div class="item-main">
            <span class="item-title">${esc(e.label)}</span>
            <span class="item-sub"><span class="kind-dot" style="background:${CAL_KINDS[e.kind].color}"></span>${esc(CAL_KINDS[e.kind].label)} · ${formatDateFr(e.date)}</span>
          </div>
          <span class="badge badge-neutral">${esc(e.item.status)}</span>
        </div>`).join('') : '<div class="item-sub">Rien de prévu sur cette période.</div>';
    }

    // =====================================================================
    // Recherche globale (touche / ou Ctrl+K)
    // =====================================================================
    const TAB_LABELS = Object.fromEntries(Object.entries(TYPES).map(([k, d]) => [k, d.full]));
    let searchHits = [];
    let searchSel = 0;
    const norm = v => String(v ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

    function openSearch() {
      document.getElementById('searchModal').classList.add('open');
      const inp = document.getElementById('searchInput');
      inp.value = '';
      renderSearch();
      setTimeout(() => inp.focus(), 30);
    }

    function renderSearch() {
      const q = norm(document.getElementById('searchInput').value.trim());
      const box = document.getElementById('searchResults');
      if (!q) {
        searchHits = [];
        box.innerHTML = '<div class="empty-state">Chercher dans toutes les rubriques : fiches, personnes, prestataires, notes et étapes de checklist.</div>';
        return;
      }
      const terms = q.split(/\s+/);
      const match = text => terms.every(t => text.includes(t));
      const hits = [];
      state.items.filter(i => tabVisible(i.type)).forEach(i => {
        const hay = norm([i.name, i.collab, i.category, i.status, i.notes, i.contact, i.eventLocation, i.location, i.provider, i.site, Object.values(i.x || {}).join(' '), (i.offers || []).map(o => o.provider).join(' '), i.blockedBy, i.blockedNote, (i.tasks || []).map(t => t.text).join(' ')].join(' '));
        if (match(hay)) hits.push({ kind: 'item', item: i, title: i.name, sub: `${TAB_LABELS[i.type] || ''} · ${i.category || ''} · ${i.status}${i.collab ? ' · ' + i.collab : ''}` });
      });
      peopleList().forEach(p => { if (match(norm(personLabel(p)))) hits.unshift({ kind: 'person', id: p.id, title: '👤 ' + personLabel(p), sub: 'Fiche personne : matériel, accès, licences, checklists' }); });
      if (tabVisible('checklists')) state.checklists.forEach((c, cIdx) => {
        if (match(norm(c.title))) hits.push({ kind: 'checklist', cIdx, title: c.title, sub: `Checklist · ${c.tasks.length} étapes` });
        else {
          const t = c.tasks.find(t => match(norm(t.text)));
          if (t) hits.push({ kind: 'checklist', cIdx, title: t.text, sub: `Étape de « ${c.title} »` });
        }
      });
      searchHits = hits.slice(0, 40);
      searchSel = 0;
      box.innerHTML = searchHits.length ? searchHits.map((h, idx) => `
        <div class="search-hit ${idx === 0 ? 'sel' : ''}" onclick="openSearchHit(${idx})">
          <div class="item-main">
            <span class="item-title" style="font-size:14px;">${esc(h.title)}</span>
            <span class="item-sub">${esc(h.sub)}</span>
          </div>
          <span class="item-sub">›</span>
        </div>`).join('') : '<div class="item-sub">Aucun résultat.</div>';
    }

    function openSearchHit(idx) {
      const h = searchHits[idx];
      if (!h) return;
      closeModal('searchModal');
      if (h.kind === 'person') { openPerson(h.id); return; }
      if (h.kind === 'item') {
        switchTab(h.item.type);
        openItemModal(h.item.type, h.item.id);
      } else {
        switchTab('checklists');
        const card = document.getElementById('cl-' + h.cIdx);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    document.getElementById('searchInput').addEventListener('input', renderSearch);
    document.getElementById('searchInput').addEventListener('keydown', (e) => {
      const rows = document.querySelectorAll('#searchResults .search-hit');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!rows.length) return;
        searchSel = (searchSel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
        rows.forEach((r, k) => r.classList.toggle('sel', k === searchSel));
        rows[searchSel].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        openSearchHit(searchSel);
      }
    });

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        openSearch();
      } else if (e.key === 'Escape') {
        const open = [...document.querySelectorAll('.modal-backdrop.open')].pop();
        if (open && open.id !== 'confirmModal') open.classList.remove('open');
      }
    });

    // =====================================================================
    // Récap hebdo copiable
    // =====================================================================
    function buildRecap() {
      const now = new Date();
      const weekAgo = Date.now() - 7 * 864e5;
      const monday = new Date(now);
      monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
      const fmtLong = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
      const label = i => `${i.name} (${TAB_LABELS[i.type] || ''})`;
      const lines = [`Récap Carnet de bord OM — semaine du ${fmtLong(monday)}`, ''];

      const done = state.items.filter(i => isItemDone(i) && !isItemClosed(i) && i.statusChangedAt && new Date(i.statusChangedAt).getTime() >= weekAgo);
      const tasksDone = state.checklists
        .map(c => ({ title: c.title, n: c.tasks.filter(t => t.done && t.doneAt && new Date(t.doneAt).getTime() >= weekAgo).length, total: c.tasks.length, pct: c.tasks.length ? Math.round(c.tasks.filter(isTaskDone).length / c.tasks.length * 100) : 0 }))
        .filter(c => c.n);
      lines.push('✅ Fait cette semaine');
      if (!done.length && !tasksDone.length) lines.push('• Rien de marqué comme terminé sur 7 jours');
      done.forEach(i => lines.push(`• ${label(i)} → ${i.status}`));
      tasksDone.forEach(c => lines.push(`• ${c.title} : ${c.n} étape${c.n > 1 ? 's' : ''} cochée${c.n > 1 ? 's' : ''} (${c.pct} % au total)`));
      lines.push('');

      const wt = waitingItems();
      if (wt.decide.length) {
        lines.push('🧭 Décisions attendues');
        wt.decide.forEach(x => lines.push(`• ${label(x.item)} — ${x.what}${x.who ? ' · décision : ' + x.who : ''} · ${waitAgeText(x.days)}${x.item.blockedNote ? ' (' + x.item.blockedNote + ')' : ''}`));
        lines.push('');
      }
      if (wt.third.length) {
        lines.push('⏳ En attente d’un tiers');
        wt.third.forEach(x => lines.push(`• ${label(x.item)} — ${x.what}${x.who ? ' · ' + x.who : ''} · ${waitAgeText(x.days)}`));
        lines.push('');
      }

      const prio = getUrgentEntries().filter(x => x.item.status !== 'Bloqué').slice(0, 8);
      if (prio.length) {
        lines.push('🔄 En cours / prioritaire');
        prio.forEach(x => lines.push(`• ${label(x.item)} — ${x.item.status}${x.badgeText && x.badgeText !== x.item.status ? ' · ' + x.badgeText : ''}`));
        lines.push('');
      }

      const focusRows = focusState().keys.map(findByKey).filter(Boolean);
      if (focusRows.length) {
        lines.push('📌 Priorités de la semaine');
        focusRows.forEach(r => lines.push(`• ${keyDone(r) ? '✓ ' : ''}${keyLabel(r)}${r.kind === 'task' ? ' (' + r.cl.title + ')' : ''}`));
        lines.push('');
      }
      const steps = checklistAlerts();
      if (steps.length) {
        lines.push('📋 Étapes de checklist en retard ou sous 7 jours, par responsable');
        const by = {};
        steps.forEach(x => { const o = x.t.owner || 'Sans responsable'; (by[o] = by[o] || []).push(x); });
        Object.keys(by).sort((a, b) => (OWNERS.indexOf(a) + 1 || 99) - (OWNERS.indexOf(b) + 1 || 99)).forEach(o => {
          lines.push(`${o} :`);
          by[o].slice(0, 8).forEach(x => lines.push(`• ${x.t.text} — ${x.cl.title} · ${x.d < 0 ? 'en retard de ' + (-x.d) + ' j' : formatDateFr(x.due)}`));
          if (by[o].length > 8) lines.push(`• … et ${by[o].length - 8} autre${by[o].length - 8 > 1 ? 's' : ''}`);
        });
        lines.push('');
      }
      const in14 = toDateStr(new Date(Date.now() + 14 * 864e5));
      const todayS = toDateStr(now);
      const upcoming = calendarEntries().filter(e => e.date >= todayS && e.date <= in14);
      lines.push('📅 Dans les 14 prochains jours');
      if (!upcoming.length) lines.push('• Rien de prévu');
      upcoming.forEach(e => lines.push(`• ${formatDateFr(e.date)} — ${CAL_KINDS[e.kind].label} : ${e.item.name}`));

      const openDemandes = state.items.filter(isDemandeOpen);
      if (openDemandes.length) {
        lines.push('', '🛠️ Demandes ouvertes');
        openDemandes.sort((a, b) => demandeAge(b) - demandeAge(a)).slice(0, 8)
          .forEach(i => lines.push(`• ${i.name}${i.location ? ' (' + i.location + ')' : ''} — ${i.status}, depuis ${demandeAge(i)} j${i.provider ? ' · ' + i.provider : ''}`));
      }
      const invTodo = state.items.filter(i => ['missing', 'expected'].includes(invoiceState(i)));
      const invRecv = state.items.filter(i => invoiceState(i) === 'received');
      if (invTodo.length || invRecv.length) {
        lines.push('', '🧾 Factures');
        if (invTodo.length) lines.push(`• ${invTodo.length} à récupérer : ${invTodo.slice(0, 6).map(i => i.name).join(', ')}${invTodo.length > 6 ? '…' : ''}`);
        if (invRecv.length) lines.push(`• ${invRecv.length} reçue(s) à transmettre à la compta`);
      }
      if (showBudgets()) {
        const { rows } = computeBudgets();
        const alerts = rows.filter(r => r.amount && (r.level === 'high' || r.level === 'med'));
        if (alerts.length) {
          lines.push('', '💶 Budgets à surveiller');
          alerts.forEach(r => lines.push(`• ${r.line.name} : ${r.verdict}`));
        }
      }
      const mAlerts = monthAlerts();
      if (mAlerts.length) {
        lines.push('', '🚨 Budgets de la période dépassés');
        mAlerts.forEach(m => lines.push(`• ${m.line.name} (${m.period.label}) : ${fmtEur(m.used)} pour ${fmtEur(m.cap)} prévus, +${fmtEur(m.over)}`));
      }
      const openChecklists = state.checklists.filter(c => c.tasks.length && c.tasks.some(t => !isTaskDone(t)));
      if (openChecklists.length) {
        lines.push('', '👥 Checklists en cours');
        openChecklists.forEach(c => {
          const d = c.tasks.filter(isTaskDone).length;
          lines.push(`• ${c.title} : ${d}/${c.tasks.length} étapes`);
        });
      }
      const often = oftenSnoozed();
      if (often.length) {
        lines.push('', '⏸️ Reportés plusieurs fois : charge ou priorités à revoir ?');
        often.forEach(o => lines.push(`• ${o.label} : ${o.n} reports`));
      }
      return lines.join('\n');
    }

    function openRecap() {
      document.getElementById('recapText').value = buildRecap();
      document.getElementById('recapModal').classList.add('open');
    }

    function copyRecap() {
      const ta = document.getElementById('recapText');
      const text = ta.value;
      const fallback = () => { ta.focus(); ta.select(); toast('Texte sélectionné : le copier avec Ctrl+C / Cmd+C'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => toast('Récap copié')).catch(fallback);
      } else fallback();
    }

    // =====================================================================
    // Version hébergée : synchro en ligne + partage en direct
    // =====================================================================
    let saveTimer = null;
    let saving = false;
    let savePending = false;
    let lastSharedBody = null;
    let lastPrivJson = null;

    // ---------- Stockage découpé : un document = un morceau de ~90 000 caractères ----------
    // Chaque enregistrement porte un identifiant de génération ; on ne relit qu'une génération complète.
    const CHUNK = 90000;
    const chunkId = k => 'p_' + String(k).padStart(3, '0');
    function newGen() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

    async function writeChunks(colPath, json, counter) {
      const gen = newGen();
      const savedAt = new Date().toISOString();
      const parts = [];
      for (let k = 0; k < json.length; k += CHUNK) parts.push(json.slice(k, k + CHUNK));
      if (!parts.length) parts.push('');
      for (let k = 0; k < parts.length; k++) {
        await remote.db.doc(`${colPath}/${chunkId(k)}`).set({ gen, n: parts.length, k, savedAt, json: parts[k] });
      }
      for (let k = parts.length; k < (counter.count || 0); k++) {
        try { await remote.db.doc(`${colPath}/${chunkId(k)}`).delete(); } catch (e) { /* morceau orphelin ignoré à la lecture */ }
      }
      counter.count = parts.length;
    }

    function assembleChunks(docs) {
      const parts = docs.filter(d => d.exists && /^p_\d+$/.test(d.id)).map(d => d.data());
      if (!parts.length) return { none: true, count: 0 };
      const count = Math.max(...docs.filter(d => /^p_\d+$/.test(d.id)).map(d => parseInt(d.id.slice(2), 10))) + 1;
      const byGen = {};
      parts.forEach(p => { (byGen[p.gen] = byGen[p.gen] || []).push(p); });
      const complete = Object.values(byGen).filter(arr => arr.length === arr[0].n && new Set(arr.map(a => a.k)).size === arr[0].n);
      if (!complete.length) return { partial: true, count };
      complete.sort((a, b) => String(b[0].savedAt || '').localeCompare(String(a[0].savedAt || '')));
      return { json: complete[0].sort((a, b) => a.k - b.k).map(p => p.json).join(''), count };
    }

    const privCounter = { count: 0 };
    const shareCounter = { count: 0 };

    function buildSharePayload(opts) {
      return { options: { sections: opts.sections || [], checklists: !!opts.checklists, costs: !!opts.costs, notes: !!opts.notes }, state: buildSharedState(opts) };
    }

    function queueRemoteSave() {
      setSync('Enregistrement…');
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveTimer = null; flushRemote(); }, 700);
    }

    async function flushRemote() {
      if (saving) { savePending = true; return; }
      saving = true;
      try {
        const json = JSON.stringify(state);
        if (json !== lastPrivJson) {
          await writeChunks(remote.privPath, json, privCounter);
          lastPrivJson = json;
        }
        const live = state.config.liveShare;
        if (live && live.enabled) {
          const body = JSON.stringify(buildSharePayload(live));
          if (body !== lastSharedBody) {
            await writeChunks('shared', JSON.stringify({ ...JSON.parse(body), generatedAt: new Date().toISOString(), live: true }), shareCounter);
            lastSharedBody = body;
            if (!remote.legacyShareCleared) { try { await remote.db.doc('shared/snapshot').delete(); } catch (e) {} remote.legacyShareCleared = true; }
          }
        }
        setSync('Synchronisé ✓');
      } catch (e) {
        if (e && e.code === 'quota_exceeded') setSync('Espace de stockage en ligne plein', true);
        else {
          setSync('Échec de la synchro — nouvel essai…', true);
          if (!e || e.code === 'unavailable') setTimeout(queueRemoteSave, 3000);
        }
      }
      saving = false;
      if (savePending) { savePending = false; flushRemote(); }
    }

    function renderLiveShareBox() {
      const box = document.getElementById('liveShareBox');
      if (!box) return;
      const canLive = HOSTED && remote.owner && remote.ready;
      box.style.display = canLive ? 'block' : 'none';
      if (!canLive) return;
      const live = state.config.liveShare;
      const on = !!(live && live.enabled);
      document.getElementById('liveShareStatus').textContent = on
        ? "Actif : les personnes avec qui cette page est partagée voient en direct une copie filtrée selon les options ci-dessus. Après un changement d'options, cliquer sur « Mettre à jour les options »."
        : "Inactif. Une fois activé, partager cette page depuis claude.ai (bouton Partager) : les lecteurs verront une copie filtrée, à jour en direct, sans pouvoir modifier.";
      document.getElementById('liveShareOnBtn').textContent = on ? 'Mettre à jour les options' : 'Activer le partage en direct';
      document.getElementById('liveShareOffBtn').style.display = on ? '' : 'none';
    }

    function enableLiveShare() {
      const opts = readShareOptions();
      if (!opts.sections.length && !opts.checklists) { toast('Cocher au moins une rubrique à inclure.'); return; }
      state.config.liveShare = { enabled: true, ...opts };
      lastSharedBody = null;
      saveState('Partage en direct activé / mis à jour');
      renderLiveShareBox();
      toast('Partage en direct actif');
    }

    async function disableLiveShare(silent = false) {
      state.config.liveShare = { ...(state.config.liveShare || {}), enabled: false };
      lastSharedBody = null;
      if (remote.db) {
        try {
          const snap = await remote.db.collection('shared').get();
          for (const d of snap.docs) await remote.db.doc('shared/' + d.id).delete();
          shareCounter.count = 0;
        } catch (e) { /* retenté à la prochaine désactivation */ }
      }
      if (silent === true) return;
      saveState('Partage en direct arrêté');
      renderLiveShareBox();
      toast('Partage en direct arrêté');
    }

    function lockForLoading(on, text) {
      isReadonly = on || IS_READER;
      document.body.classList.toggle('is-readonly', isReadonly);
      if (on) setBanner(text || 'Chargement des données…');
      else if (!IS_READER) setBanner('Aperçu de la vue lecteur — les modifications sont désactivées.');
      renderAll();
    }

    async function hostedInit() {
      HOSTED = true;
      lockForLoading(true, 'Connexion…');
      setSync('Connexion…');
      let db = null, user = null;
      try {
        [db, user, remote.downloads] = await Promise.all([claude.use('db'), claude.use('user'), claude.use('downloads')]);
      } catch (e) { db = null; }
      if (!db || !user) {
        // Pas de stockage en ligne (non connecté, ou vue qui ne le permet pas) : on reste local à ce navigateur
        setSync('Données dans ce navigateur uniquement', true);
        HOSTED = !!remote.downloads;
        lockForLoading(false);
        return;
      }
      remote.db = db;
      remote.user = user;
      const owner = await user.isOwner().catch(() => false);

      if (owner) {
        const uid = await user.id().catch(() => null);
        if (!uid) { setSync('Synchro indisponible', true); lockForLoading(true, "Impossible d'identifier le compte. Recharger la page."); return; }
        remote.owner = true;
        remote.privPath = `data/users/${uid}`;
        const slow = setTimeout(() => setSync('Connexion lente…', true), 10000);
        db.collection(remote.privPath).onSnapshot(snap => {
          const got = assembleChunks(snap.docs);
          privCounter.count = Math.max(privCounter.count, got.count);
          // Ancien enregistrement en un seul bloc (avant la v8)
          const legacy = snap.docs.find(d => d.id === 'office' && d.exists && d.data().json);
          let remoteJson = got.json || (got.none && legacy ? legacy.data().json : null);
          if (snap.metadata.fromCache && !remote.ready) {
            if (remoteJson) { try { state = normalizeState(JSON.parse(remoteJson)); renderAll(); } catch (e) {} }
            return;
          }
          if (got.partial) return; // enregistrement en cours depuis un autre appareil : on attend la suite
          clearTimeout(slow);
          if (!remote.ready) {
            remote.ready = true;
            if (remoteJson) {
              try { state = normalizeState(JSON.parse(remoteJson)); } catch (e) {}
              if (got.json) lastPrivJson = got.json;
              else queueRemoteSave(); // reprise de l'ancien bloc au nouveau format
            } else if (state.items.length || state.checklists.some(c => c.tasks.length)) {
              queueRemoteSave(); // première ouverture : on envoie ce qui était déjà dans ce navigateur
            }
            store.set(STORAGE_KEY, JSON.stringify(state));
            setSync('Synchronisé ✓');
            lockForLoading(false);
            return;
          }
          // Modification faite depuis un autre appareil : on l'applique si rien n'est en cours ici
          if (got.json && !snap.metadata.hasPendingWrites && !saving && !saveTimer && got.json !== JSON.stringify(state)) {
            try {
              state = normalizeState(JSON.parse(got.json));
              lastPrivJson = got.json;
              store.set(STORAGE_KEY, JSON.stringify(state));
              renderAll();
              toast('Mis à jour depuis un autre appareil');
            } catch (e) {}
          }
        }, err => {
          clearTimeout(slow);
          setSync('Synchro impossible', true);
          if (!remote.ready) lockForLoading(true, 'Impossible de charger les données en ligne. Recharger la page un peu plus tard.');
        });
      } else {
        // Lecteur : copie filtrée, en direct
        IS_READER = true;
        isReadonly = true;
        document.body.classList.add('is-readonly', 'is-reader');
        SNAPSHOT = { live: true, empty: false, generatedAt: null, options: { sections: [], checklists: false, costs: false, notes: false }, state: normalizeState(null) };
        state = SNAPSHOT.state;
        setSync('');
        setBanner('Vue lecteur · chargement…');
        renderAll();
        const slow = setTimeout(() => setBanner('Vue lecteur · les données partagées ne sont pas joignables pour le moment.'), 10000);
        db.collection('shared').onSnapshot(snap => {
          const got = assembleChunks(snap.docs);
          const legacy = snap.docs.find(d => d.id === 'snapshot' && d.exists && d.data().json);
          const json = got.json || (got.none && legacy ? legacy.data().json : null);
          if (snap.metadata.fromCache && !json) return;
          if (!snap.metadata.fromCache) clearTimeout(slow);
          if (got.partial) return;
          if (!json) {
            SNAPSHOT = { ...SNAPSHOT, empty: true, generatedAt: null };
            state = normalizeState(null);
            renderAll();
            setBanner('Vue lecteur · rien n’est partagé pour le moment');
            return;
          }
          try {
            const p = JSON.parse(json);
            SNAPSHOT = { ...p, live: true, empty: false };
            state = normalizeState(p.state);
            renderAll();
          } catch (e) {}
        }, err => {
          clearTimeout(slow);
          setBanner('Vue lecteur · accès aux données partagées impossible.');
        });
      }
    }

    function startHosted() {
      if (IS_SNAPSHOT_FILE || IS_DEMO) return;
      if (window.claude && typeof window.claude.use === 'function') hostedInit();
    }

    // =====================================================================
    // Navigation à deux niveaux : espaces + sous-onglets
    // =====================================================================
    let currentTab = 'accueil';
    const lastTabBySpace = {};

    function tabCounts() {
      const counts = {};
      getUrgentEntries().forEach(x => { counts[x.item.type] = (counts[x.item.type] || 0) + 1; });
      if (moduleOn('budgets')) counts.budgets = monthAlerts().length;
      if (tabVisible('checklists')) counts.checklists = new Set(checklistAlerts().map(x => x.cIdx)).size;
      if (moduleOn('factures')) counts.factures = visibleItems().filter(i => ['missing', 'expected', 'gap'].includes(invoiceState(i))).length;
      return counts;
    }

    function renderNav() {
      const visible = NAV.filter(n => tabVisible(n.key));
      if (currentTab !== 'parametres' && !visible.some(n => n.key === currentTab)) currentTab = 'accueil';
      const curSpace = currentTab === 'parametres' ? null : (NAV.find(n => n.key === currentTab) || {}).space;
      const spaces = SPACES.filter(sp => visible.some(n => n.space === sp.key));
      const counts = tabCounts();
      const spaceHas = sp => visible.some(n => n.space === sp && counts[n.key]);
      const spBtn = (sp, short) => `<button type="button" class="space-btn ${sp.key === curSpace ? 'active' : ''}" onclick="openSpace('${sp.key}')" aria-label="${esc(sp.label)}">
          <span class="sp-ic">${sp.icon}</span><span class="sp-lb">${esc(short ? (sp.short || sp.label) : sp.label)}</span>${spaceHas(sp.key) ? '<span class="sp-dot"></span>' : ''}
        </button>`;
      document.getElementById('spaceNav').innerHTML = spaces.map(sp => spBtn(sp, false)).join('');
      document.querySelector('.pill-nav').classList.toggle('crowded', spaces.length + (sitesList().length ? 1.5 : 0) > 7);
      document.getElementById('bottomNav').innerHTML = spaces.map(sp => spBtn(sp, true)).join('');
      const sub = document.getElementById('subNav');
      if (curSpace) {
        sub.innerHTML = visible.filter(n => n.space === curSpace).map(n => `
          <button type="button" class="sub-btn nav-btn ${n.key === currentTab ? 'active' : ''}" data-tab="${n.key}" onclick="switchTab('${n.key}')">
            ${esc(n.label)}${counts[n.key] ? `<span class="sub-count">${counts[n.key]}</span>` : ''}
          </button>`).join('');
      } else {
        sub.innerHTML = `<span class="sub-title">⚙️ Paramètres</span>`;
      }
      const gear = document.querySelector('.nav-gear');
      if (gear) gear.classList.toggle('active', currentTab === 'parametres');
      // Filtre de site
      const sel = document.getElementById('siteFilter');
      const sites = sitesList();
      sel.style.display = sites.length ? '' : 'none';
      sel.innerHTML = `<option value="">Tous sites</option>` + sites.map(s => `<option value="${esc(s)}" ${s === siteFilter ? 'selected' : ''}>${esc(s)}</option>`).join('');
      // Panneau affiché + bandeau seulement sur la Synthèse
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${currentTab}`));
      document.querySelector('.hero').style.display = currentTab === 'accueil' ? '' : 'none';
    }

    function switchTab(tab) {
      currentTab = tab;
      const n = NAV.find(x => x.key === tab);
      if (n) lastTabBySpace[n.space] = tab;
      renderNav();
      window.scrollTo({ top: 0 });
    }

    function openSpace(space) {
      const options = NAV.filter(n => n.space === space && tabVisible(n.key));
      if (!options.length) return;
      const last = lastTabBySpace[space];
      switchTab(options.some(n => n.key === last) ? last : options[0].key);
    }

    // =====================================================================
    // Panneaux des rubriques décrites dans le registre (générés une fois)
    // =====================================================================
    const GENERIC_TOP = {
      securite: `<div class="filter-bar edit-only"><button type="button" class="btn btn-secondary btn-sm" onclick="addSecurityPresets()">+ Ajouter les contrôles courants</button><span class="item-sub">Périodicités indicatives : à ajuster selon le bâtiment et les contrats.</span></div>`,
      acces: `<div id="accesAlerts"></div>`
    };

    function buildGenericPanels() {
      const box = document.getElementById('genericPanels');
      box.innerHTML = Object.entries(TYPES).filter(([type]) => !document.getElementById('tab-' + type)).map(([type, d]) => `
        <section id="tab-${type}" class="tab-panel">
          <div class="card">
            <div class="section-head">
              <div>
                <h2>${esc(d.full)}</h2>
                <p>${esc(d.desc || '')}</p>
              </div>
              <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
                <div class="vt" data-vt="${type}"></div>
                <button class="btn btn-primary edit-only" onclick="openItemModal('${type}')">+ ${esc(d.add || 'Ajouter')}</button>
              </div>
            </div>
            ${GENERIC_TOP[type] || ''}
            <div class="item-list" id="${type}List"></div>
          </div>
        </section>`).join('');
    }

    // =====================================================================
    // Champs propres à chaque rubrique dans le formulaire
    // =====================================================================
    function renderGenericFields(type, item) {
      const fields = typeDef(type).fields || [];
      const box = document.getElementById('genericFields');
      box.style.display = fields.length ? 'block' : 'none';
      box.innerHTML = fields.length ? `<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">${fields.map(f => {
        const raw = item ? xv(item, f.k) : undefined;
        const v = raw == null || raw === '' ? (item ? '' : (f.def ?? '')) : raw;
        let input;
        if (f.type === 'select' || f.type === 'ref') {
          let opts = f.type === 'ref' ? ['', ...state.items.filter(i => i.type === f.ref).map(i => i.name)] : f.options;
          if (v && !opts.includes(v)) opts = [...opts, v];
          input = `<select class="form-control" id="gf_${f.k}">${opts.map(o => `<option value="${esc(o)}" ${o === v ? 'selected' : ''}>${esc(o || '—')}</option>`).join('')}</select>`;
        } else {
          const t = f.type === 'number' ? 'number' : (f.type === 'date' ? 'date' : 'text');
          input = `<input type="${t}" class="form-control" id="gf_${f.k}" value="${esc(v)}" ${t === 'number' ? 'step="any" min="0"' : ''} placeholder="${esc(f.ph || '')}" />`;
        }
        const label = f.money ? f.label.replace('€', mainSym()) : f.label;
        return `<div class="form-group" style="margin-bottom:0;${f.wide ? ' grid-column:1 / -1;' : ''}" data-fk="${f.k}"${f.only ? ` data-only="${esc(f.only)}"` : ''}><label data-base="${esc(label)}">${esc(label)}</label>${input}</div>`;
      }).join('')}</div>` : '';
    }

    // Rubrique à plusieurs configurations (matériel acheté ou loué) : champs, libellés et rythme du coût
    function applyFieldMode(type, isNew) {
      const def = typeDef(type);
      if (!def.modeKey) return;
      const sel = document.getElementById('gf_' + def.modeKey);
      if (!sel) return;
      const sync = (changed) => {
        const mode = sel.value;
        document.querySelectorAll('#genericFields [data-fk]').forEach(box => {
          const f = (def.fields || []).find(x => x.k === box.dataset.fk);
          if (!f) return;
          box.style.display = !f.only || f.only === mode ? '' : 'none';
          const lab = box.querySelector('label');
          lab.textContent = (f.labels && f.labels[mode]) || lab.dataset.base;
        });
        const rent = mode === 'Location';
        document.getElementById('costLabel').textContent = rent ? 'Loyer' : 'Prix d’achat';
        document.getElementById('itemCost').placeholder = rent ? 'Ex : 59' : 'Ex : 1 890';
        const per = document.getElementById('itemCostPeriod');
        if (changed || isNew) per.value = rent ? 'Mensuel' : 'Ponctuel';
        document.getElementById('expenseDateLabel').textContent = rent ? 'Première échéance du loyer' : 'Date de l’achat';
      };
      sel.onchange = () => { sync(true); updateBudgetExplain(); };
      sync(false);
    }

    function collectGenericFields(type) {
      const x = {};
      (typeDef(type).fields || []).forEach(f => {
        const el = document.getElementById('gf_' + f.k);
        if (!el) return;
        const v = el.value.trim();
        x[f.k] = f.type === 'number' ? (v === '' ? null : parseFloat(v)) : v;
      });
      return x;
    }

    function genericSubline(i) {
      const parts = [];
      (typeDef(i.type).fields || []).filter(f => f.sub).forEach(f => {
        const v = xv(i, f.k);
        if (v == null || v === '') return;
        parts.push(`${esc(f.label.replace(/ \(.*\)$/, ''))} : ${f.type === 'date' ? formatDateFr(v) : esc(v)}`);
      });
      const st = typeDef(i.type).stock;
      if (st) {
        const q = xv(i, st.qty);
        if (q != null && q !== '') parts.push(`<b>${esc(q)}</b> ${esc(xv(i, 'unit') || 'en stock')}${st.min && xv(i, st.min) != null && xv(i, st.min) !== '' ? ' · seuil ' + esc(xv(i, st.min)) : ''}`);
      }
      if (i.type === 'securite' || i.type === 'procedures') {
        const next = xv(i, 'nextDate') || (xv(i, 'lastDate') && xv(i, 'period') ? addMonthsStr(xv(i, 'lastDate'), xv(i, 'period')) : null);
        if (next) parts.push(`${i.type === 'securite' ? 'Prochain contrôle' : 'Prochaine revue'} : ${formatDateFr(next)}`);
      }
      if (i.type === 'flotte' && renewalDate(i)) parts.push('Renouvellement : ' + formatDateFr(renewalDate(i)));
      if (i.type === 'licences') {
        const b = parseFloat(xv(i, 'seatsBought')), u = parseFloat(xv(i, 'seatsUsed'));
        if (!isNaN(b)) parts.push(`${isNaN(u) ? '?' : u} / ${b} sièges utilisés`);
      }
      if (i.type === 'sinistres') {
        const e = xv(i, 'estimate'), p = xv(i, 'paid');
        if (e) parts.push('Estimé ' + fmtEur(e) + (p ? ' · indemnisé ' + fmtEur(p) : ''));
      }
      if (i.type === 'devis' && (i.offers || []).length) {
        const prices = i.offers.map(o => parseFloat(o.price)).filter(n => !isNaN(n));
        const ret = i.offers[i.retained];
        parts.push(`${i.offers.length} devis${prices.length ? ' · de ' + fmtEur(Math.min(...prices)) + ' à ' + fmtEur(Math.max(...prices)) : ''}${ret ? ' · retenu : ' + esc(ret.provider) : ''}`);
      }
      if (i.type === 'stock_espaces') {
        const n = state.items.filter(x => x.type === 'stock_inventaire' && xv(x, 'space') === i.name && !isItemClosed(x)).length;
        if (xv(i, 'occupancy') != null && xv(i, 'occupancy') !== '') parts.push(`occupé à ${esc(xv(i, 'occupancy'))} %`);
        if (n) parts.push(`${n} article${n > 1 ? 's' : ''} inventorié${n > 1 ? 's' : ''}`);
      }
      return parts;
    }

    // Stock : boutons − / +
    function adjustQty(id, delta) {
      if (isReadonly) return;
      const item = state.items.find(i => i.id === id);
      if (!item) return;
      const st = typeDef(item.type).stock;
      item.x = item.x || {};
      const q = Math.max(0, (parseFloat(item.x[st.qty]) || 0) + delta);
      item.x[st.qty] = q;
      if (st.min) {
        const m = parseFloat(item.x[st.min]);
        if (!isNaN(m) && q <= m && item.status === 'En stock') { item.status = 'À commander'; item.statusChangedAt = new Date().toISOString(); }
        if (!isNaN(m) && q > m && item.status !== 'En stock') { item.status = 'En stock'; item.statusChangedAt = new Date().toISOString(); }
      }
      item.updatedAt = new Date().toISOString();
      saveState();
    }

    function stockControls(i) {
      const st = typeDef(i.type).stock;
      if (!st) return '';
      return `<span class="qty-ctl edit-only"><button type="button" onclick="event.stopPropagation(); adjustQty(${Number(i.id)}, -1)" aria-label="Retirer 1">−</button><b>${esc(xv(i, st.qty) ?? 0)}</b><button type="button" onclick="event.stopPropagation(); adjustQty(${Number(i.id)}, 1)" aria-label="Ajouter 1">+</button></span>`;
    }

    // =====================================================================
    // Devis comparés
    // =====================================================================
    let modalOffers = [];
    let modalRetained = -1;

    function renderOffers() {
      const box = document.getElementById('offersList');
      if (!box) return;
      const prices = modalOffers.map(o => parseFloat(o.price)).filter(n => !isNaN(n));
      const min = prices.length ? Math.min(...prices) : null;
      box.innerHTML = modalOffers.length ? `<div class="offer-grid">${modalOffers.map((o, k) => `
        <div class="offer ${k === modalRetained ? 'retained' : ''}">
          <div class="offer-top"><b>${esc(o.provider || 'Prestataire ' + (k + 1))}</b>${parseFloat(o.price) === min && prices.length > 1 ? '<span class="badge badge-low">Le moins cher</span>' : ''}</div>
          <div class="offer-price">${o.price !== '' && o.price != null ? fmtEur(parseFloat(o.price)) : '—'}</div>
          <div class="item-sub">${o.delay ? 'Délai : ' + esc(o.delay) : ''}${o.note ? (o.delay ? ' · ' : '') + esc(o.note) : ''}</div>
          <div style="display:flex; gap:6px; margin-top:6px;" class="edit-only">
            <button type="button" class="btn btn-secondary btn-sm" onclick="modalRetained=${k === modalRetained ? -1 : k}; renderOffers();">${k === modalRetained ? '✓ Retenu' : 'Retenir'}</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="modalOffers.splice(${k},1); if(modalRetained===${k}) modalRetained=-1; else if(modalRetained>${k}) modalRetained--; renderOffers();">Retirer</button>
          </div>
          ${k === modalRetained ? '<div class="badge badge-accent" style="margin-top:6px;">Retenu</div>' : ''}
        </div>`).join('')}</div>` : '<div class="item-sub" style="margin-bottom:8px;">Aucun devis ajouté.</div>';
    }

    function addOffer() {
      const g = id => document.getElementById(id);
      const provider = g('offProvider').value.trim();
      if (!provider) return;
      modalOffers.push({ provider, price: g('offPrice').value === '' ? '' : parseFloat(g('offPrice').value), delay: g('offDelay').value.trim(), note: g('offNote').value.trim() });
      ['offProvider', 'offPrice', 'offDelay', 'offNote'].forEach(id => { g(id).value = ''; });
      renderOffers();
    }

    function offersText(i) {
      const lines = [`Comparatif — ${i.name}`, ''];
      (i.offers || []).forEach((o, k) => lines.push(`• ${o.provider} : ${o.price !== '' && o.price != null ? fmtEur(parseFloat(o.price)) : 'prix non communiqué'}${o.delay ? ' · délai ' + o.delay : ''}${o.note ? ' · ' + o.note : ''}${k === i.retained ? '  ← retenu' : ''}`));
      if (i.notes) lines.push('', 'Critères / remarques : ' + i.notes);
      return lines.join('\n');
    }

    function copyOffers(id) {
      const i = state.items.find(x => x.id === id);
      if (!i) return;
      const text = offersText(i);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast('Comparatif copié')).catch(() => toast('Copie impossible ici'));
      else toast('Copie impossible ici');
    }

    // =====================================================================
    // Sécurité : contrôles courants
    // =====================================================================
    const SECURITY_PRESETS = [
      ['Vérification des extincteurs', 'Incendie', 12],
      ['Vérification des installations électriques', 'Électricité', 12],
      ['Alarme incendie / système de sécurité incendie', 'Incendie', 12],
      ['Éclairage de sécurité (BAES)', 'Électricité', 12],
      ['Exercice d’évacuation', 'Évacuation', 6],
      ['Mise à jour du DUERP', 'DUERP & prévention', 12],
      ['Affichages obligatoires à jour', 'Affichages obligatoires', 12],
      ['Trousses de premiers secours', 'Premiers secours', 6],
      ['Registre de sécurité complété', 'Registre de sécurité', 12]
    ];

    function addSecurityPresets() {
      if (isReadonly) return;
      const now = new Date().toISOString();
      const existing = state.items.filter(i => i.type === 'securite').map(i => i.name.toLowerCase());
      let n = 0;
      SECURITY_PRESETS.forEach(([name, cat, period], k) => {
        if (existing.includes(name.toLowerCase())) return;
        state.items.push({ id: Date.now() + k, type: 'securite', name, category: cat, status: 'À planifier', urgency: 'none', x: { period, lastDate: '', nextDate: '', provider: '' }, tasks: [], links: [], createdAt: now, updatedAt: now, statusChangedAt: now });
        n++;
      });
      saveState();
      toast(n ? `${n} contrôles ajoutés : renseigner la date du dernier passage` : 'Ces contrôles sont déjà dans la liste');
    }

    // =====================================================================
    // Vues : renouvellement IT, licences, accès, coûts par site
    // =====================================================================
    function renderRenewal() {
      const box = document.getElementById('renewList');
      if (!box) return;
      const list = visibleItems().filter(i => i.type === 'flotte');
      const dated = list.filter(i => renewalDate(i)).map(i => ({ i, date: renewalDate(i), cost: xv(i, 'mode') === 'Location' ? 0 : (parseFloat(xv(i, 'replaceCost')) || parseFloat(i.cost) || 0) }))
        .sort((a, b) => a.date.localeCompare(b.date));
      const year = new Date().getFullYear();
      const byYear = {};
      dated.forEach(x => {
        const y = Math.max(year, parseInt(x.date.slice(0, 4), 10));
        (byYear[y] = byYear[y] || { n: 0, cost: 0 }); byYear[y].n++; byYear[y].cost += x.cost;
      });
      const years = [year, year + 1, year + 2, year + 3];
      document.getElementById('renewYears').innerHTML = years.map(y => `
        <div class="card renew-year">
          <div class="kpi-label">${y === year ? y + ' (et retards)' : y}</div>
          <div class="kpi-value">${fmtEur((byYear[y] || {}).cost || 0)}</div>
          <div class="item-sub">${(byYear[y] || {}).n || 0} équipement${((byYear[y] || {}).n || 0) > 1 ? 's' : ''} à renouveler</div>
        </div>`).join('');
      const missing = list.length - dated.length;
      document.getElementById('renewHint').textContent = missing
        ? `${missing} équipement${missing > 1 ? 's' : ''} sans date d'achat ni fin de location : les compléter dans Matériel pour les inclure.`
        : 'Coût estimé = coût de remplacement indiqué sur la fiche, sinon son prix d’achat.';
      box.innerHTML = dated.length ? dated.map(({ i, date, cost }) => {
        const d = daysUntil(date);
        const cls = d < 0 ? 'high' : d <= 90 ? 'med' : 'neutral';
        return `<div class="item-row clickable" onclick="openItemModal('flotte', ${Number(i.id)})">
          <div class="item-main"><span class="item-title">${esc(i.name)}</span>
            <span class="item-sub">${i.collab ? '👤 ' + esc(i.collab) + ' · ' : ''}${esc(i.category || '')}${xv(i, 'condition') ? ' · ' + esc(xv(i, 'condition')) : ''}${cost ? ' · ' + fmtEur(cost) : ''}</span></div>
          <span class="badge badge-${cls}">${d < 0 ? 'Dépassé depuis ' + (-d) + ' j' : formatDateFr(date)}</span>
        </div>`;
      }).join('') : '<div class="item-sub">Aucun équipement daté pour le moment.</div>';
    }

    function renderLicenceSummary() {
      const el = document.getElementById('licSummary');
      if (!el) return;
      let unused = 0, cost = 0;
      visibleItems().filter(i => i.type === 'licences' && !isItemClosed(i)).forEach(i => {
        const b = parseFloat(xv(i, 'seatsBought')), u = parseFloat(xv(i, 'seatsUsed'));
        if (isNaN(b) || isNaN(u) || u >= b) return;
        unused += b - u;
        const c = parseFloat(i.cost) || 0;
        const yearly = isRecurring(i) ? c * 12 / PERIOD_STEP[i.costPeriod] : 0;
        if (yearly && b) cost += yearly * (b - u) / b;
      });
      el.style.display = unused ? '' : 'none';
      el.innerHTML = unused ? `<span>💡 ${unused} siège${unused > 1 ? 's' : ''} payé${unused > 1 ? 's' : ''} mais inutilisé${unused > 1 ? 's' : ''}${cost && showBudgets() ? ', soit environ ' + fmtEur(cost) + ' par an' : ''}. Penser aussi aux doublons d'outils et aux formules plus adaptées.</span>` : '';
    }

    function renderAccesAlerts() {
      const el = document.getElementById('accesAlerts');
      if (!el) return;
      const held = visibleItems().filter(i => i.type === 'acces' && i.status === 'Actif' && i.collab && isLeaving(i.collab, i.collabId));
      el.innerHTML = held.length ? `<div class="notice-bar"><span>🚪 Départs en cours : ${held.length} accès encore actif${held.length > 1 ? 's' : ''} (${[...new Set(held.map(i => esc(i.collab)))].join(', ')}). Penser à les récupérer et à les passer en « Restitué ».</span></div>` : '';
    }

    function renderSiteCosts() {
      const card = document.getElementById('siteCostCard');
      if (!card) return;
      const sites = sitesList();
      if (!sites.length || !showBudgets()) { card.style.display = 'none'; return; }
      card.style.display = '';
      const P = fiscalPeriod();
      const rows = [...sites, ''].map(s => ({ site: s, monthly: 0, year: 0, n: 0 }));
      state.items.filter(i => TYPES[i.type] && moduleOn(i.type)).forEach(i => {
        const row = rows.find(r => r.site === (sites.includes(i.site) ? i.site : ''));
        const a = itemBudget(i, P);
        const used = a.spent + a.engaged;
        if (!used && !a.planned) return;
        row.year += used; row.n++;
        if (isRecurring(i) && !isItemClosed(i)) row.monthly += monthlyEquiv(i);
      });
      const max = Math.max(1, ...rows.map(r => r.year));
      document.getElementById('siteCostRows').innerHTML = rows.filter(r => r.site || r.n).map(r => `
        <div class="bud-row">
          <div class="bud-top"><span class="bud-name">${r.site ? esc(r.site) : 'Groupe / non affecté'}</span><span class="bud-rest">${fmtEur(r.year)}</span></div>
          <div class="bud-bar"><i style="width:${(r.year / max * 100).toFixed(1)}%; background:var(--accent-2);"></i></div>
          <div class="bud-figs"><span>Récurrent <b>${fmtEur(r.monthly)}/mois</b></span><span>${r.n} fiche${r.n > 1 ? 's' : ''} avec un montant</span></div>
        </div>`).join('');
      document.getElementById('siteCostSub').textContent = `Consommé (dépensé + engagé) sur l'exercice ${P.label}, toutes familles confondues.`;
    }

    // =====================================================================
    // Modules : activation
    // =====================================================================
    function openModulesModal() {
      const mods = state.config.modules || {};
      document.getElementById('modulesBody').innerHTML = SPACES.map(sp => {
        const items = NAV.filter(n => n.space === sp.key && !n.core);
        if (!items.length) return '';
        return `<div class="mod-space"><div class="detail-label">${sp.icon} ${esc(sp.label)}</div>
          ${items.map(n => `<label class="share-opt"><input type="checkbox" data-mod="${n.key}" ${mods[n.key] !== false ? 'checked' : ''} />
            <span><b>${esc(TYPES[n.key] ? TYPES[n.key].full : n.label)}</b><br /><span class="item-sub">${esc(TYPES[n.key] ? (TYPES[n.key].desc || '') : (MODULE_HELP[n.key] || ''))}${n.needs ? ' (nécessite ' + esc(TYPES[n.needs].label) + ')' : ''}</span></span></label>`).join('')}
        </div>`;
      }).join('');
      document.getElementById('modulesModal').classList.add('open');
    }

    function saveModules() {
      const mods = { ...(state.config.modules || {}) };
      document.querySelectorAll('#modulesBody [data-mod]').forEach(c => { mods[c.dataset.mod] = c.checked; });
      state.config.modules = mods;
      closeModal('modulesModal');
      saveState();
      toast('Modules mis à jour');
    }

    // =====================================================================
    // v8 : noms tolérants, renommages propagés, hors famille, checklists en cours, export CSV
    // =====================================================================
    // Comparaison de noms insensible aux accents, à la casse et aux espaces
    function sameName(a, b) {
      const n = v => String(v ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
      return !!n(a) && n(a) === n(b);
    }

    // Une fiche renommée met à jour les fiches qui la référencent (inventaire → espace, PV → véhicule…)
    function propagateRename(type, oldName, newName) {
      if (!oldName || !newName || oldName === newName) return 0;
      let n = 0;
      state.items.forEach(i => {
        (typeDef(i.type).fields || []).forEach(f => {
          if (f.type === 'ref' && f.ref === type && i.x && i.x[f.k] === oldName) { i.x[f.k] = newName; n++; }
        });
      });
      return n;
    }

    // Sites modifiés dans Personnaliser : un site remplacé par un autre (même position) est renommé sur ses fiches
    function applySiteChanges(oldSites, newSites) {
      const removed = oldSites.filter(s => !newSites.includes(s));
      const added = newSites.filter(s => !oldSites.includes(s));
      let moved = 0;
      if (removed.length && removed.length === added.length) {
        removed.forEach((oldS, k) => {
          state.items.forEach(i => { if (i.site === oldS) { i.site = added[k]; moved++; } });
          if (siteFilter === oldS) { siteFilter = added[k]; store.set('office_ops_site', siteFilter); }
        });
        if (moved) toast(`${moved} fiche${moved > 1 ? 's' : ''} suivent le site renommé`);
      }
      return moved;
    }

    function orphanSites() {
      const sites = sitesList();
      return [...new Set(state.items.filter(i => i.site && !sites.includes(i.site)).map(i => i.site))];
    }

    function reassignSite(oldSite, newSite) {
      if (isReadonly) return;
      let n = 0;
      state.items.forEach(i => { if (i.site === oldSite) { i.site = newSite; n++; } });
      saveState();
      toast(`${n} fiche${n > 1 ? 's' : ''} rattachée${n > 1 ? 's' : ''} à ${newSite || 'tout le groupe'}`);
    }

    // ---------- Fiches hors famille ----------
    function setBudgetLine(id, lineId) {
      if (isReadonly) return;
      const i = state.items.find(x => x.id === id);
      if (!i) return;
      i.budgetLine = lineId;
      i.updatedAt = new Date().toISOString();
      saveState();
      toast('Fiche rangée dans la famille');
    }

    function addTypeToLine(type, lineId) {
      if (isReadonly || !lineId) return;
      const l = budgetLines().find(x => x.id === lineId);
      if (!l) return;
      if (!(l.types || []).includes(type)) l.types = [...(l.types || []), type];
      saveState();
      toast(`${typeDef(type).full} sera désormais rangé dans « ${l.name} »`);
    }

    function renderOutsideBudget() {
      const card = document.getElementById('outsideCard');
      if (!card) return;
      if (!showBudgets()) { card.style.display = 'none'; return; }
      const P = fiscalPeriod();
      const list = visibleItems().filter(i => {
        const a = itemBudget(i, P);
        return (a.spent || a.engaged || a.planned) && !budgetLineFor(i);
      });
      card.style.display = list.length ? '' : 'none';
      if (!list.length) return;
      const lines = budgetLines();
      const opts = `<option value="">Ranger dans…</option>` + lines.map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
      const types = [...new Set(list.map(i => i.type))];
      document.getElementById('outsideTypes').innerHTML = types.map(t => `
        <div class="filter-bar edit-only" style="margin-bottom:8px;">
          <span class="item-sub">Toutes les fiches « ${esc(typeDef(t).full)} » :</span>
          <select class="form-control inv-select" onchange="addTypeToLine('${t}', this.value)" aria-label="Famille pour ${esc(typeDef(t).full)}">${opts.replace('Ranger dans…', 'Ranger la rubrique dans…')}</select>
        </div>`).join('');
      document.getElementById('outsideList').innerHTML = list.map(i => {
        const a = itemBudget(i, P);
        return `<div class="item-row">
          <div class="item-main"><span class="item-title">${esc(i.name)}</span>
            <span class="item-sub">${esc(typeDef(i.type).full)} · ${esc(i.category || '')} · ${fmtEur(a.spent + a.engaged + a.planned)}</span></div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <select class="form-control inv-select edit-only" onchange="setBudgetLine(${Number(i.id)}, this.value)" aria-label="Famille">${opts}</select>
            <button class="btn btn-secondary btn-sm" onclick="openItemModal('${i.type}', ${Number(i.id)})">${isReadonly ? 'Voir' : 'Fiche'}</button>
          </div>
        </div>`;
      }).join('');
    }

    // ---------- Checklists en cours sur la Synthèse ----------
    function openChecklist(cIdx) {
      switchTab('checklists');
      setTimeout(() => { const c = document.getElementById('cl-' + cIdx); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    }

    // Couleur d'avancement : gris à 0 %, vert franc à 100 %
    function pctColor(p) {
      // 0 % gris foncé → orange → jaune → vert clair → 100 % vert intense
      const stops = [[0, [75, 85, 99]], [25, [249, 115, 22]], [50, [234, 179, 8]], [75, [132, 204, 22]], [100, [21, 128, 61]]];
      const v = Math.max(0, Math.min(100, Number(p) || 0));
      let k = 0;
      while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
      const [p0, a] = stops[k], [p1, b] = stops[k + 1];
      const t = (v - p0) / (p1 - p0);
      return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(', ')})`;
    }

    function renderChecklistsSummary() {
      const card = document.getElementById('clSummaryCard');
      if (!card) return;
      const open = state.checklists.map((c, cIdx) => ({ c, cIdx })).filter(({ c }) => c.tasks.length && c.tasks.some(t => !isTaskDone(t)));
      const show = tabVisible('checklists') && open.length;
      card.style.display = show ? '' : 'none';
      if (!show) return;
      document.getElementById('clSummaryList').innerHTML = open.map(({ c, cIdx }) => {
        const done = c.tasks.filter(isTaskDone).length;
        const pct = Math.round(done / c.tasks.length * 100);
        const next = c.tasks.find(t => !isTaskDone(t));
        const dated = c.tasks.filter(t => !isTaskDone(t)).map(t => ({ t, due: taskDue(c, t) })).filter(x => x.due).sort((a, b) => a.due.localeCompare(b.due));
        const late = dated.filter(x => daysUntil(x.due) < 0).length;
        const nx = dated[0] ? dated[0].t : next;
        return `<div class="item-row clickable" onclick="openChecklist(${cIdx})">
          <div class="item-main" style="gap:6px;">
            <span class="item-title">${esc(c.title)}</span>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%; background:${pctColor(pct)};"></div></div>
            <span class="item-sub">Prochaine étape : ${esc(nx ? nx.text : '')}${dated[0] ? ' · ' + formatDateFr(dated[0].due) : ''}${late ? ` · <b style="color: var(--danger-t)">${plural(late, 'étape en retard', 'étapes en retard')}</b>` : ''}</span>
          </div>
          <div class="cl-count"><b>${done}<small>/${c.tasks.length}</small></b><span style="color:${pctColor(pct)}">${pct} %</span><em>étapes faites</em></div>
        </div>`;
      }).join('');
    }

    // ---------- Export CSV (ouvrable dans Excel en français) ----------
    function csvCell(v) {
      const s = v == null ? '' : String(v);
      return '"' + s.replace(/"/g, '""') + '"';
    }
    function csvNumber(v) {
      if (v == null || v === '' || isNaN(parseFloat(v))) return '';
      return String(parseFloat(v)).replace('.', ',');
    }

    function buildCsv(type) {
      const items = state.items.filter(i => TYPES[i.type] && moduleOn(i.type) && (type === '_all' || i.type === type));
      const common = [
        ['Rubrique', i => typeDef(i.type).full],
        ['Nom', i => i.name],
        ['Catégorie', i => i.category],
        ['Statut', i => i.status],
        ['Site', i => i.site || ''],
        ['Personne', i => i.collab || ''],
        ['Montant', i => csvNumber(i.cost)],
        ['Devise', i => i.cost ? CUR_SYM[itemCur(i)] : ''],
        ['Périodicité', i => i.cost ? (i.costPeriod || 'Ponctuel') : ''],
        ['Date de dépense / début', i => i.expenseDate || ''],
        ['Échéance', i => dueOf(i) || ''],
        ['Limite de préavis', i => noticeDeadline(i) || ''],
        ['Facture', i => i.invoiceStatus || ''],
        ['Famille', i => (budgetLineFor(i) || {}).name || ''],
        ['Alerte', i => { const d = deadlineInfo(i), m = moduleAlert(i); return [d && d.text, m && m.text].filter(Boolean).join(' · '); }],
        ['Notes', i => i.notes || '']
      ];
      let extra = [];
      if (type !== '_all') {
        extra = (typeDef(type).fields || []).map(f => [f.label, i => f.type === 'number' ? csvNumber(xv(i, f.k)) : (xv(i, f.k) ?? '')]);
        if (type === 'events') extra.push(['Date de l’événement', i => i.eventDate || ''], ['Lieu / canal', i => i.eventLocation || ''], ['Participants', i => i.eventParticipants || ''], ['Budget prévu (€)', i => csvNumber(i.eventBudget)]);
        if (type === 'admin') extra.push(['Renouvellement', i => i.renewalType || ''], ['Contact', i => i.contact || '']);
        if (type === 'licences') extra.push(['Renouvellement', i => i.licRenewalType || '']);
        if (type === 'demandes') extra.push(['Lieu', i => i.location || ''], ['Prestataire', i => i.provider || ''], ['Ouverte depuis (j)', i => isDemandeOpen(i) ? demandeAge(i) : '']);
        if (type === 'devis') extra.push(['Devis', i => (i.offers || []).map((o, k) => `${o.provider} ${o.price !== '' && o.price != null ? o.price + ' €' : ''}${k === i.retained ? ' (retenu)' : ''}`).join(' | ')]);
      } else {
        extra = [['Détails', i => (typeDef(i.type).fields || []).filter(f => xv(i, f.k) != null && xv(i, f.k) !== '').map(f => `${f.label} : ${xv(i, f.k)}`).join(' · ')]];
      }
      const cols = [...common, ...extra];
      const rows = [cols.map(c => csvCell(c[0])).join(';')];
      items.forEach(i => rows.push(cols.map(c => csvCell(c[1](i))).join(';')));
      return '﻿' + rows.join('\r\n');
    }

    function renderCsvSelect() {
      const sel = document.getElementById('csvType');
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML = `<option value="_all">Toutes les fiches</option>` + Object.entries(TYPES).filter(([t]) => moduleOn(t)).map(([t, d]) => `<option value="${t}">${esc(d.full)}</option>`).join('');
      if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
    }

    async function exportCsv() {
      const type = document.getElementById('csvType').value || '_all';
      const slug = type === '_all' ? 'toutes-les-fiches' : typeDef(type).full.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const ok = await saveFile(`carnet-de-bord-om-${slug}-${toDateStr(new Date())}.csv`, buildCsv(type), 'text/csv');
      if (ok) toast('Export CSV prêt');
    }

    // =====================================================================
    // v9 : duplication, filtres & tri par rubrique, doublons, horizon 90 j, impression
    // =====================================================================

    // ---------- Duplication ----------
    function shiftYearStr(v) {
      if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
      const d = parseDateStr(v);
      d.setFullYear(d.getFullYear() + 1);
      return toDateStr(d);
    }

    function duplicateItem(id, nextYear) {
      const src = state.items.find(i => i.id === id);
      if (!src || isReadonly) return;
      const c = JSON.parse(JSON.stringify(src));
      delete c.id; delete c.createdAt; delete c.updatedAt; delete c.statusChangedAt; delete c.invoiceUpdatedAt;
      c.invoiceStatus = '';
      c.invoiceNote = '';
      c.tasks = (c.tasks || []).map(t => ({ ...t, done: false }));
      if (nextYear) {
        ['eventDate', 'dueDate', 'licDueDate', 'expenseDate'].forEach(k => { if (c[k]) c[k] = shiftYearStr(c[k]); });
        (typeDef(c.type).fields || []).forEach(f => { if (f.type === 'date' && c.x && c.x[f.k]) c.x[f.k] = shiftYearStr(c.x[f.k]); });
        c.name = c.name.replace(/\b(20\d{2})\b/g, y => String(+y + 1));
        if (c.name === src.name) c.name += ' (année suivante)';
      } else {
        c.name += ' (copie)';
      }
      closeModal('itemModal');
      setTimeout(() => openItemModal(c.type, null, c), 30);
    }

    // ---------- Doublons (alerte non bloquante) ----------
    const DUP_KEY = { flotte: { k: 'serial', label: 'ce numéro de série' }, acces: { k: 'ident', label: 'ce numéro de badge / clé' } };

    function checkDuplicate() {
      const box = document.getElementById('dupWarn');
      if (!box) return;
      const type = document.getElementById('itemType').value;
      const id = Number(document.getElementById('itemId').value) || null;
      if (isReadonly || !type) { box.style.display = 'none'; return; }
      const spec = DUP_KEY[type];
      let match = null, what = '';
      if (spec) {
        const el = document.getElementById('gf_' + spec.k);
        const v = el ? el.value.trim() : '';
        if (v) { match = state.items.find(i => i.type === type && i.id !== id && sameName(xv(i, spec.k), v)); what = spec.label; }
      } else {
        const v = document.getElementById('itemName').value.trim();
        if (v.length >= 3) { match = state.items.find(i => i.type === type && i.id !== id && sameName(i.name, v)); what = 'ce nom'; }
      }
      box.style.display = match ? 'flex' : 'none';
      if (match) box.innerHTML = `<span>⚠️ Une fiche avec ${what} existe déjà : « ${esc(match.name)} » (${esc(match.status)}${match.site ? ', ' + esc(match.site) : ''}).</span><button type="button" class="btn btn-secondary btn-sm" onclick="openItemModal('${match.type}', ${Number(match.id)})">Ouvrir</button>`;
    }
    document.getElementById('itemForm').addEventListener('input', e => {
      if (e.target.id === 'itemName' || (e.target.id || '').startsWith('gf_')) checkDuplicate();
    });

    // ---------- Filtres & tri dans chaque rubrique ----------
    const listState = {};
    const SORTS = [
      ['auto', 'Tri par défaut'], ['urgence', 'Urgence'], ['echeance', 'Échéance'], ['montant', 'Montant'],
      ['nom', 'Nom (A → Z)'], ['statut', 'Statut'], ['recent', 'Modifié récemment']
    ];
    function ls(type) { return listState[type] = listState[type] || { q: '', cat: '', st: '', sort: 'auto' }; }

    function itemNextDate(i) {
      const d = deadlineInfo(i);
      if (d) return d.ref;
      const dates = [dueOf(i), i.eventDate, ...moduleDates(i).map(e => e.date)].filter(Boolean).sort();
      return dates[0] || null;
    }
    function itemYearlyAmount(i) {
      const c = parseFloat(i.cost) || 0;
      if (isRecurring(i)) return c * 12 / PERIOD_STEP[i.costPeriod];
      return c || parseFloat(i.eventBudget) || 0;
    }
    function urgencyRank(i) {
      const d = deadlineInfo(i), m = moduleAlert(i);
      if ((d && d.level === 'high') || (m && m.level === 'high') || i.status === 'Bloqué' || i.urgency === 'high') return 0;
      if (d || m || i.urgency === 'med') return 1;
      if (i.urgency === 'low') return 2;
      return 3;
    }

    function applyListTools(type, list) {
      const st = ls(type);
      if (st.q) {
        const terms = norm(st.q).split(/\s+/).filter(Boolean);
        list = list.filter(i => {
          const hay = norm([i.name, i.collab, i.category, i.status, i.notes, i.site, i.contact, i.location, i.provider, i.eventLocation, Object.values(i.x || {}).join(' ')].join(' '));
          return terms.every(t => hay.includes(t));
        });
      }
      if (st.cat) list = list.filter(i => i.category === st.cat);
      if (st.st) list = list.filter(i => i.status === st.st);
      const byName = (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
      const statuses = getStatuses(type);
      const sorters = {
        urgence: (a, b) => urgencyRank(a) - urgencyRank(b) || (itemNextDate(a) || '9999').localeCompare(itemNextDate(b) || '9999') || byName(a, b),
        echeance: (a, b) => (itemNextDate(a) || '9999').localeCompare(itemNextDate(b) || '9999') || byName(a, b),
        montant: (a, b) => itemYearlyAmount(b) - itemYearlyAmount(a) || byName(a, b),
        nom: byName,
        statut: (a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status) || byName(a, b),
        recent: (a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
      };
      if (sorters[st.sort]) list = [...list].sort(sorters[st.sort]);
      return list;
    }

    function setListTool(type, key, value) {
      ls(type)[key] = value;
      renderListOrKanban(type, type + 'List');
    }

    function ensureListTools(type, container, shown, total) {
      let bar = document.getElementById('tools_' + type);
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'list-tools';
        bar.id = 'tools_' + type;
        bar.innerHTML = `
          <input type="search" class="form-control lt-q" placeholder="Filtrer cette liste…" aria-label="Filtrer cette liste" oninput="setListTool('${type}', 'q', this.value)" />
          <select class="form-control lt-cat" aria-label="Catégorie" onchange="setListTool('${type}', 'cat', this.value)"></select>
          <select class="form-control lt-st" aria-label="Statut" onchange="setListTool('${type}', 'st', this.value)"></select>
          <select class="form-control lt-sort" aria-label="Tri" onchange="setListTool('${type}', 'sort', this.value)">${SORTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          <span class="item-sub lt-count"></span>`;
        container.parentNode.insertBefore(bar, container);
      }
      const st = ls(type);
      const cats = [...new Set([...catsOf(type), ...state.items.filter(i => i.type === type).map(i => i.category).filter(Boolean)])];
      const sts = [...new Set([...getStatuses(type), ...state.items.filter(i => i.type === type).map(i => i.status).filter(Boolean)])];
      const catSel = bar.querySelector('.lt-cat'), stSel = bar.querySelector('.lt-st');
      if (document.activeElement !== catSel) catSel.innerHTML = `<option value="">Catégories</option>` + cats.map(c => `<option value="${esc(c)}" ${c === st.cat ? 'selected' : ''}>${esc(c)}</option>`).join('');
      if (document.activeElement !== stSel) stSel.innerHTML = `<option value="">Statuts</option>` + sts.map(c => `<option value="${esc(c)}" ${c === st.st ? 'selected' : ''}>${esc(c)}</option>`).join('');
      bar.querySelector('.lt-sort').value = st.sort;
      const filtered = st.q || st.cat || st.st;
      bar.querySelector('.lt-count').textContent = total ? (filtered || shown !== total ? `${shown} sur ${total}` : `${total} fiche${total > 1 ? 's' : ''}`) : '';
      bar.style.display = total ? '' : 'none';
    }

    // ---------- Compteur de modifications non exportées (version fichier) ----------
    function unsavedCount() { return (state.meta && state.meta.changes) || 0; }

    // ---------- Horizon 90 jours ----------
    function renderHorizon() {
      const box = document.getElementById('horizonCols');
      if (!box) return;
      const today = toDateStr(new Date());
      const cols = [
        { title: 'Sous 30 jours', sub: 'et en retard', min: -90, max: 30, cls: 'high' },
        { title: '31 à 60 jours', sub: 'à préparer', min: 31, max: 60, cls: 'med' },
        { title: '61 à 90 jours', sub: 'à anticiper', min: 61, max: 90, cls: 'low' }
      ];
      const entries = calendarEntries().filter(e => {
        const d = daysUntil(e.date);
        if (d < 0 && (e.kind === 'event' || e.kind === 'move')) return false;
        return d >= -90 && d <= 90;
      });
      box.innerHTML = cols.map(c => {
        const list = entries.filter(e => { const d = daysUntil(e.date); return d >= c.min && d <= c.max; });
        return `<div class="hz-col">
          <div class="hz-head"><b>${c.title}</b><span class="item-sub">${c.sub}</span><span class="badge badge-${list.length ? c.cls : 'neutral'}">${list.length}</span></div>
          ${list.length ? list.map(e => {
            const d = daysUntil(e.date);
            return `<div class="hz-item" onclick="${entryOpen(e)}">
              <span class="kind-dot" style="background:${CAL_KINDS[e.kind].color}"></span>
              <span class="hz-main"><span class="hz-label">${esc(e.label)}</span><span class="item-sub">${esc(CAL_KINDS[e.kind].label)} · ${d < 0 ? '<b style="color: var(--danger-t)">en retard de ' + (-d) + ' j</b>' : d === 0 ? "aujourd'hui" : formatDateFr(e.date) + ' (J-' + d + ')'}</span></span>
            </div>`;
          }).join('') : '<div class="item-sub" style="padding:8px 2px;">Rien de prévu.</div>'}
        </div>`;
      }).join('');
    }

    // ---------- Impression ----------
    function currentViewName() {
      const n = NAV.find(x => x.key === currentTab);
      if (currentTab === 'parametres') return 'Paramètres';
      return n ? (TYPES[n.key] ? TYPES[n.key].full : n.label) : 'Vue';
    }

    async function printView() {
      const panel = document.getElementById('tab-' + currentTab);
      if (!panel) return;
      if (!HOSTED) {
        document.getElementById('printTitle').textContent = `${state.config.title || 'Carnet de bord OM'} — ${currentViewName()}`;
        document.getElementById('printDate').textContent = 'Édité le ' + new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + (sitesList().includes(siteFilter) ? ' · site ' + siteFilter : '');
        try { window.print(); return; } catch (e) { /* on bascule sur la version imprimable */ }
      }
      // Page hébergée : l'impression directe est bloquée, on télécharge une version imprimable
      const clone = panel.cloneNode(true);
      clone.classList.add('active');
      clone.querySelectorAll('select').forEach(sel => {
        const span = document.createElement('span');
        span.className = 'badge badge-neutral';
        span.textContent = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
        if (sel.closest('.list-tools') || sel.classList.contains('edit-only')) sel.remove(); else sel.replaceWith(span);
      });
      clone.querySelectorAll('button, input, .edit-only, .list-tools, .vt, .filter-bar, label.btn').forEach(el => el.remove());
      const heroHtml = currentTab === 'accueil' ? document.querySelector('.hero').outerHTML : '';
      const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
      const sf = sitesList().includes(siteFilter) ? ' · site ' + siteFilter : '';
      const title = `${state.config.title || 'Carnet de bord OM'} — ${currentViewName()}`;
      const html = `<!DOCTYPE html><html lang="fr" data-theme="light"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
        <link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700;800&display=swap" rel="stylesheet">
        <style>${css}\n.print-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;border-bottom:2px solid #11131a;padding-bottom:10px;margin-bottom:18px}.print-head h1{font-size:22px}.tab-panel{display:block!important}</style></head>
        <body><div class="container"><div class="print-head"><h1>${esc(title)}</h1><span class="item-sub">Édité le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}${esc(sf)}</span></div>${heroHtml}${clone.outerHTML}</div>
        <script>window.addEventListener('load',function(){setTimeout(function(){window.print();},400);});<\/script></body></html>`;
      const slug = currentViewName().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const ok = await saveFile(`carnet-de-bord-om-${slug}-${toDateStr(new Date())}.html`, html, 'text/html');
      if (ok) toast('Version imprimable prête : l’ouvrir puis l’imprimer ou l’enregistrer en PDF');
    }

    // =====================================================================
    // v12 : plafond mensuel par famille, alerte de dépassement, report sur le mois suivant
    // =====================================================================
    let monthOffset = 0; // 0 = mois en cours dans la carte « Mois par mois »

    function ymOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
    function ymShift(ym, k) { const [y, m] = ym.split('-').map(Number); return ymOf(new Date(y, m - 1 + k, 1)); }
    function ymRange(ym) { const [y, m] = ym.split('-').map(Number); return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1) }; }
    function ymLabel(ym, withYear = true) { const { start } = ymRange(ym); return start.toLocaleDateString('fr-FR', withYear ? { month: 'long', year: 'numeric' } : { month: 'long' }); }

    // Montant d'une fiche consommé (dépensé + engagé) sur un mois donné
    function itemMonthAmount(i, ym) {
      if (typeDef(i.type).budget === false) return 0;
      const R = ymRange(ym);
      if (isRecurring(i)) {
        if (NOT_YET.includes(i.status)) return 0;
        return recurringPayments(i, R.start, R.end).length * parseFloat(i.cost);
      }
      const a = itemBudget(i, R);
      return a.spent + a.engaged;
    }

    function carries() { return Array.isArray(state.config.budgetCarry) ? state.config.budgetCarry : []; }
    function dismissed() { return Array.isArray(state.config.budgetDismiss) ? state.config.budgetDismiss : []; }

    // Période de suivi d'une famille contenant le mois ym : le mois, ou le trimestre de l'exercice
    function periodOf(line, ym) {
      if (lineRhythm(line) === 'quarter') {
        const idx = fiscalIndex(ym), q = Math.floor(idx / 3);
        const start = ymShift(ym, -(idx % 3));
        const months = [start, ymShift(start, 1), ymShift(start, 2)];
        return { key: 'Q' + start, start, months, q, kind: 'quarter', short: `T${q + 1}`, label: `T${q + 1} (${shortMonth(months[0])} → ${shortMonth(months[2])})`, word: 'ce trimestre' };
      }
      return { key: ym, start: ym, months: [ym], kind: 'month', short: ymLabel(ym, false), label: ymLabel(ym), word: 'ce mois-ci' };
    }
    function periodFromKey(line, key) { return periodOf(line, key.startsWith('Q') ? key.slice(1) : key); }
    function nextPeriod(line, p) { return periodOf(line, ymShift(p.start, p.months.length)); }

    function periodPlan(line, p) {
      const r = lineRhythm(line);
      if (r === 'quarter') return lineQuarters(line)[p.q] || 0;
      if (r === 'custom') return lineMonths(line)[fiscalIndex(p.start)] || 0;
      return num(line.amount) / 12;
    }

    // Situation d'une famille sur sa période : consommé, prévu, reports reçus, prévu effectif, dépassement
    function lineMonth(line, ym) {
      const p = ym.startsWith('Q') ? periodFromKey(line, ym) : periodOf(line, ym);
      const items = visibleItems().filter(i => { const l = budgetLineFor(i); return l && l.id === line.id; });
      const used = items.reduce((t, i) => t + p.months.reduce((s, m) => s + itemMonthAmount(i, m), 0), 0);
      const base = periodPlan(line, p);
      const inCarry = carries().filter(c => c.line === line.id && c.to === p.key).reduce((t, c) => t + c.amount, 0);
      const outCarry = carries().find(c => c.line === line.id && c.from === p.key) || null;
      const cap = base - inCarry;
      return { line, ym: p.key, period: p, used, base, inCarry, cap, over: base ? used - cap : 0, outCarry, dismissed: dismissed().some(d => d.line === line.id && d.month === p.key) };
    }

    // Dépassements à traiter : période en cours et période précédente, non reportés et non ignorés
    function monthAlerts() {
      if (!showBudgets()) return [];
      const now = ymOf(new Date());
      const out = [];
      budgetLines().forEach(l => {
        if ((l.types || []).length && (l.types || []).every(t => !moduleOn(t))) return;
        const cur = periodOf(l, now);
        const prev = periodOf(l, ymShift(cur.start, -1));
        [prev, cur].forEach(p => {
          const m = lineMonth(l, p.key);
          if (m.base && m.over > 0.5 && !m.outCarry && !m.dismissed) out.push(m);
        });
      });
      return out;
    }

    function carryOver(lineId, key) {
      if (isReadonly) return;
      const line = budgetLines().find(l => l.id === lineId);
      if (!line) return;
      const m = lineMonth(line, key);
      if (m.over <= 0) return;
      const amount = Math.round(m.over * 100) / 100;
      const to = nextPeriod(line, m.period);
      state.config.budgetCarry = [...carries(), { id: 'c_' + Date.now(), line: lineId, from: m.period.key, to: to.key, amount }];
      saveState();
      const next = lineMonth(line, to.key);
      toast(`${fmtEur(amount)} reportés sur ${to.short} : prévu ramené à ${fmtEur(next.cap)}`);
    }

    function undoCarry(id) {
      if (isReadonly) return;
      state.config.budgetCarry = carries().filter(c => c.id !== id);
      saveState();
      toast('Report annulé');
    }

    function dismissMonthAlert(lineId, key) {
      if (isReadonly) return;
      state.config.budgetDismiss = [...dismissed(), { line: lineId, month: key }];
      saveState();
      toast('Alerte ignorée pour cette période');
    }

    function monthAlertHtml(m) {
      const next = nextPeriod(m.line, m.period);
      const when = m.period.kind === 'quarter' ? `au ${m.period.label}` : `en ${m.period.short}`;
      return `<div class="notice-bar month-alert">
        <span>⚠️ <b>${esc(m.line.name)}</b> : ${fmtEur(m.used)} consommés ${when} pour ${fmtEur(m.cap)} prévus${m.inCarry ? ' (après report)' : ''}, soit <b>${fmtEur(m.over)} de dépassement</b>.</span>
        <span class="edit-only" style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" onclick="carryOver('${esc(m.line.id)}', '${m.period.key}')">Reporter sur ${esc(next.short)}</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="dismissMonthAlert('${esc(m.line.id)}', '${m.period.key}')">Ignorer</button>
        </span>
      </div>`;
    }

    function shiftMonthView(k) {
      monthOffset = k === 0 ? 0 : monthOffset + k;
      renderMonthCard();
      renderBudgetTable();
    }

    function renderMonthCard() {
      const card = document.getElementById('monthCard');
      if (!card) return;
      if (!showBudgets()) { card.style.display = 'none'; return; }
      card.style.display = '';
      const ym = ymShift(ymOf(new Date()), monthOffset);
      document.getElementById('monthTitle').textContent = `Mois par mois · ${ymLabel(ym)}`;
      const lines = budgetLines().filter(l => !((l.types || []).length && (l.types || []).every(t => !moduleOn(t))));
      const rows = lines.map(l => lineMonth(l, ym)).filter(m => m.base || m.used);
      const keys = new Set(rows.map(m => m.period.key));
      document.getElementById('monthAlerts').innerHTML = monthAlerts().filter(m => keys.has(m.period.key) && rows.some(r => r.line.id === m.line.id && r.period.key === m.period.key)).map(monthAlertHtml).join('');
      const src = m => lineRhythm(m.line) === 'quarter' ? 'trimestre' : lineRhythm(m.line) === 'custom' ? 'échéancier' : 'budget ÷ 12';
      document.getElementById('monthRows').innerHTML = rows.length ? rows.map(m => {
        const scale = Math.max(m.base, m.used, 1);
        const level = !m.base ? 'neutral' : m.over > 0.5 ? (m.outCarry ? 'med' : 'high') : (m.used > m.cap * 0.85 ? 'med' : 'low');
        const verdict = !m.base ? 'Rien de prévu sur cette période'
          : m.over > 0.5 ? (m.outCarry ? `Dépassement de ${fmtEur(m.over)} reporté sur ${nextPeriod(m.line, m.period).short}` : `Dépassé de ${fmtEur(m.over)}`)
          : `Reste ${fmtEur(m.cap - m.used)} ${m.period.word}`;
        return `<div class="bud-row">
          <div class="bud-top"><span class="bud-name">${esc(m.line.name)}${m.period.kind === 'quarter' ? ` <span class="item-sub">· ${esc(m.period.label)}</span>` : ''}</span><span class="bud-rest" style="color:${level === 'high' ? 'var(--danger)' : 'var(--text)'}">${fmtEur(m.used)}${m.base ? ' / ' + fmtEur(m.cap) : ''}</span></div>
          <div class="bud-bar"><i style="width:${Math.min(100, m.used / scale * 100).toFixed(1)}%; background:${level === 'high' ? 'var(--danger)' : 'var(--accent)'};"></i>${m.base ? `<span class="pace" style="left:${Math.min(100, Math.max(0, m.cap) / scale * 100).toFixed(1)}%"></span>` : ''}</div>
          <div class="bud-figs">
            <span>Prévu <b>${m.base ? fmtEur(m.base) : '—'}</b>${m.base && src(m) ? ` (${src(m)})` : ''}</span>
            ${m.inCarry ? `<span>Report reçu <b>−${fmtEur(m.inCarry)}</b></span>` : ''}
            <span>Consommé <b>${fmtEur(m.used)}</b></span>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <span class="badge badge-${level}" style="white-space:normal;">${esc(verdict)}</span>
            ${m.outCarry ? `<button type="button" class="btn btn-secondary btn-sm edit-only" onclick="undoCarry('${esc(m.outCarry.id)}')">Annuler le report</button>` : ''}
          </div>
        </div>`;
      }).join('') : '<div class="item-sub">Aucune famille avec un montant. Les renseigner dans « Régler les familles ».</div>';
    }

    // =====================================================================
    // v13 : actions rapides, priorités en deux blocs, offboarding relié, explication budgétaire, démarrage guidé
    // =====================================================================

    // ---------- Départs : qui part, qu'est-ce qu'il détient encore ----------

    function heldBy(name, id) {
      return state.items.filter(i => TYPES[i.type] && moduleOn(i.type) && i.collab && samePerson(id, name, i.collabId, i.collab) && (
        (i.type === 'flotte' && ['Attribué', 'En réparation', 'À restituer', 'Livré'].includes(i.status)) ||
        (i.type === 'acces' && ['Actif', 'À restituer', 'Perdu'].includes(i.status)) ||
        (i.type === 'licences' && i.status === 'Actif / Attribué') ||
        (i.type === 'vehicules' && i.status === 'En service')
      ));
    }

    function offboardingBlock(cl) {
      if (checklistKind(cl) !== 'offboarding') return '';
      const name = checklistPersonName(cl);
      if (!name && !cl.personId) return '';
      const held = heldBy(name, cl.personId);
      const label = { flotte: 'Matériel', acces: 'Accès', licences: 'Licence', vehicules: 'Véhicule' };
      if (!held.length) return `<div class="off-block ok"><b>✓ Matériel et accès :</b> rien n'est encore attribué à ${esc(name)} dans l'outil.</div>`;
      return `<div class="off-block">
        <div class="off-head"><b>À récupérer ou couper auprès de ${esc(name)}${cl.refDate ? ' avant le ' + esc(longDay(cl.refDate)) : ''}</b><span class="badge badge-med">${held.length}</span></div>
        ${held.map(i => `<div class="off-row">
          <span><span class="item-sub">${label[i.type]}</span> ${esc(i.name)}${xv(i, 'serial') ? ' <span class="item-sub">· ' + esc(xv(i, 'serial')) + '</span>' : ''}${xv(i, 'ident') ? ' <span class="item-sub">· ' + esc(xv(i, 'ident')) + '</span>' : ''}</span>
          <button type="button" class="btn btn-secondary btn-sm" onclick="openItemModal('${i.type}', ${Number(i.id)})">${isReadonly ? 'Voir' : 'Ouvrir la fiche'}</button>
        </div>`).join('')}
        ${cl.refDate ? '' : '<span class="item-sub">Indiquer le dernier jour ci-dessus pour dater les alertes de restitution.</span>'}
      </div>`;
    }

    // ---------- Explication budgétaire dans le formulaire ----------
    function updateBudgetExplain() {
      const el = document.getElementById('budgetExplain');
      if (!el) return;
      const type = document.getElementById('itemType').value;
      if (!type || typeDef(type).budget === false || !document.getElementById('itemModal').classList.contains('open')) { el.style.display = 'none'; return; }
      let p;
      try { p = buildItemPayload(); } catch (e) { el.style.display = 'none'; return; }
      const id = Number(document.getElementById('itemId').value) || null;
      const old = id ? state.items.find(i => i.id === id) : null;
      p.createdAt = (old && old.createdAt) || new Date().toISOString();
      p.statusChangedAt = old && old.status === p.status ? old.statusChangedAt : new Date().toISOString();
      const P = fiscalPeriod();
      const amount = parseFloat(p.cost) || (type === 'events' ? parseFloat(p.eventBudget) || 0 : 0);
      el.style.display = 'block';
      if (amount && !inMainCur(p)) {
        el.innerHTML = `Montant en ${CUR_NAME[itemCur(p)]} : il n'est pas compté dans les budgets, qui sont tenus en ${CUR_NAME[mainCur()]}.`;
        return;
      }
      if (!amount) {
        const auto0 = budgetLineFor({ ...p, budgetLine: '' });
        const sel0 = document.getElementById('itemBudgetLine');
        if (sel0 && sel0.options[0]) sel0.options[0].textContent = auto0 ? `Automatique : ${auto0.name}` : 'Automatique : aucune famille';
        el.innerHTML = '💶 Ajouter un montant pour suivre cette fiche dans les budgets.'; return;
      }
      const a = itemBudget(p, P);
      const auto = budgetLineFor({ ...p, budgetLine: '' });
      const sel = document.getElementById('itemBudgetLine');
      if (sel && sel.options[0]) sel.options[0].textContent = auto ? `Automatique : ${auto.name}` : 'Automatique : aucune famille';
      const line = budgetLineFor(p);
      const env = line ? `Famille : <b>${esc(line.name)}</b>.` : '<b>Aucune famille</b> ne couvre cette rubrique : elle apparaîtra dans « Fiches hors famille ».';
      let what;
      if (isItemClosed(p)) what = `Statut « ${esc(p.status)} » : la fiche ne compte plus dans les budgets${isRecurring(p) ? ', sauf la part déjà écoulée' : ''}.`;
      else if (isRecurring(p)) {
        const n = recurringPayments(p, P.start, P.end).length;
        const first = p.expenseDate ? ` à partir du ${formatDateFr(p.expenseDate)}` : '';
        if (!n) what = `Coût de ${fmtEur(parseFloat(p.cost))} ${PERIOD_WORD[p.costPeriod]}${first} : aucune échéance sur l'exercice ${esc(P.label)}.`;
        else if (a.planned) what = `Coût récurrent compté en <b>Prévu</b> tant que le statut est « ${esc(p.status)} » : ${n} échéance${n > 1 ? 's' : ''}, ${fmtEur(a.planned)} sur l'exercice ${esc(P.label)}.`;
        else what = `${fmtEur(parseFloat(p.cost))} ${PERIOD_WORD[p.costPeriod]}${first}, compté dans le mois de chaque échéance. Sur l'exercice ${esc(P.label)} : ${n} échéance${n > 1 ? 's' : ''}, <b>${fmtEur(a.spent)} dépensés</b> à ce jour et <b>${fmtEur(a.engaged)} engagés</b>.`;
      } else if (!a.spent && !a.engaged && !a.planned) {
        what = `Daté hors de l'exercice ${esc(P.label)} : non compté dans les budgets de cet exercice.`;
      } else {
        const why = INVOICE_IN.includes(p.invoiceStatus) ? 'la facture est reçue' : `le statut est « ${esc(p.status)} »`;
        const bucket = a.spent ? 'Dépensé' : a.engaged ? 'Engagé' : 'Prévu';
        what = `Compté en <b>${bucket}</b> (${fmtEur(amount)}) car ${why}.${bucket === 'Prévu' ? ' Il ne réduit pas encore le reste disponible.' : ''}${type === 'events' && !parseFloat(p.cost) ? ' Budget prévu utilisé tant que le coût réel n’est pas saisi.' : ''}`;
      }
      el.innerHTML = `💶 ${what} ${env}`;
    }
    ['input', 'change'].forEach(ev => document.getElementById('itemForm').addEventListener(ev, () => setTimeout(updateBudgetExplain, 0)));

    // ---------- Démarrage guidé ----------
    const ESSENTIAL = ['demandes', 'locaux', 'securite', 'admin', 'fournisseurs', 'factures', 'flotte', 'licences', 'budgets', 'checklists', 'events'];

    function applyPreset(kind) {
      if (isReadonly) return;
      const mods = {};
      NAV.filter(n => !n.core).forEach(n => { mods[n.key] = kind === 'complet' ? !['vehicules', 'pv'].includes(n.key) : ESSENTIAL.includes(n.key); });
      state.config.modules = mods;
      state.meta = { ...(state.meta || {}), setupDone: true };
      closeModal('modulesModal');
      saveState(null, { noCount: true });
      toast(kind === 'complet' ? 'Rubriques activées. Le Parc auto et les PV se cochent à la main.' : 'Configuration Essentiel activée');
    }

    function skipSetup() {
      state.meta = { ...(state.meta || {}), setupDone: true };
      saveState(null, { noCount: true });
    }

    function setupCardHtml() {
      const hasData = state.items.length || state.checklists.some(c => c.tasks.length);
      if (IS_READER || isReadonly || hasData || (state.meta && state.meta.setupDone)) return '';
      if (HOSTED && !remote.ready) return '';
      return `<div class="setup-card">
        <div><h2>Bienvenue ! Par quoi commencer ?</h2><p class="item-sub">Les rubriques s'ajoutent ou se retirent à tout moment dans ⚙️ → Modules. Les données ne sont jamais effacées.</p></div>
        <div class="setup-grid">
          <button type="button" class="setup-opt" onclick="applyPreset('essentiel')"><b>Essentiel</b><span>Demandes, prestataires, sécurité, contrats, factures, matériel, licences, budgets, checklists, événements. Idéal pour démarrer ou pour une PME.</span></button>
          <button type="button" class="setup-opt" onclick="startDemo('complet')"><b>🎭 D'abord une démonstration</b><span>Découvrir l'outil avec une entreprise fictive, toutes les rubriques remplies. Rien n'est enregistré dans les vraies données.</span></button>
          <button type="button" class="setup-opt" onclick="applyPreset('complet')"><b>Complet</b><span>Tout ce qui précède, plus bail, accès, consommables, devis, sinistres, renouvellement IT, stockage externe et procédures.</span></button>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" onclick="skipSetup()">Garder la configuration actuelle</button>
      </div>`;
    }

    // =====================================================================
    // v15 : bandeau utile — ta journée à gauche, les budgets qui comptent à droite
    // =====================================================================
    const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
    function longDay(dateStr) {
      const d = parseDateStr(dateStr);
      return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
    }
    function isoWeek(d) {
      const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      const day = t.getUTCDay() || 7;
      t.setUTCDate(t.getUTCDate() + 4 - day);
      const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
      return Math.ceil(((t - y0) / 864e5 + 1) / 7);
    }
    function heroGo(where) {
      if (where === 'urgent' || where === 'later') {
        switchTab('accueil');
        if (where === 'later' && !laterOpen) { laterOpen = true; store.set('office_ops_later_open', 'true'); renderUrgent(); }
        setTimeout(() => { const el = where === 'later' ? document.querySelector('#urgentList details.urg-later') : document.getElementById('urgentList'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50);
        return;
      }
      switchTab(where);
    }

    function renderHeroBrief() {
      const now = new Date();
      const today = toDateStr(now);
      const badge = document.getElementById('heroBadge');
      const title = document.getElementById('heroTitle');
      const sub = document.getElementById('heroSubtitle');
      const chips = document.getElementById('heroChips');
      const dayTxt = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      if (!IS_READER) badge.textContent = `${dayTxt.charAt(0).toUpperCase() + dayTxt.slice(1)} · semaine ${isoWeek(now)}`;
      const name = (state.config.firstName || '').trim();
      const ph = document.getElementById('heroPhoto');
      const photo = state.config.heroPhoto || '';
      ph.hidden = !photo;
      ph.style.backgroundImage = photo ? `url("${photo}")` : '';
      title.textContent = IS_READER ? `Point au ${now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : `${now.getHours() >= 18 ? 'Bonsoir' : 'Bonjour'}${name ? ' ' + name : ''}`;

      const urgents = allUrgent();
      const high = urgents.filter(u => u.effUrgency === 'high');
      const later = urgents.length - high.length;
      const entries = calendarEntries().filter(e => e.date && daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
      const topBox = document.getElementById('heroTop');
      const openOf = x => x.kind === 'cl' ? `openChecklist(${x.cIdx})` : `openItemModal('${x.item.type}', ${Number(x.item.id)})`;
      const nameOf = x => x.kind === 'cl' ? x.cl.title : x.item.name;
      // Quand tombe un sujet : en retard de…, aujourd'hui, avant le…
      const whenOf = x => {
        const dates = x.kind === 'cl' ? [x.due] : calendarEntries().filter(e => e.item.id === x.item.id && e.date).map(e => e.date).sort();
        const late = dates.find(d => daysUntil(d) < 0 && daysUntil(d) >= -90);
        const next = dates.find(d => daysUntil(d) >= 0);
        return late ? `En retard de ${plural(-daysUntil(late), 'jour', 'jours')}` : next ? (daysUntil(next) === 0 ? "À faire aujourd'hui" : `Avant ${longDay(next)}`) : '';
      };
      if (urgents.length) {
        const word = IS_READER ? ['sujet en cours', 'sujets en cours'] : ['sujet à traiter', 'sujets à traiter'];
        const seg = (n, label, go, cls) => n ? (IS_READER ? `<span class="${cls}">${n} ${label}</span>` : `<button type="button" class="hero-seg ${cls}" onclick="heroGo('${go}')">${n} ${label}</button>`) : '';
        sub.innerHTML = `<b>${plural(urgents.length, word[0], word[1])}</b><span class="hero-split">${[seg(high.length, 'maintenant', 'urgent', 'now'), seg(later, 'à anticiper', 'later', 'later')].filter(Boolean).join('<span class="sep">·</span>')}</span>`;
        const top = urgents[0];
        const when = whenOf(top);
        const reason = top.badgeText && !['Haute', 'Moyenne', 'Basse'].includes(top.badgeText) ? top.badgeText : (top.badgeText ? 'Priorité ' + top.badgeText.toLowerCase() : '');
        const context = top.kind === 'cl'
          ? `Prochaine étape : ${top.steps[0].t.text}`
          : `${(POLES.find(p => p.type === top.item.type) || {}).label || ''}${sitesList().length && top.item.site ? ' · ' + top.item.site : ''} · ${top.item.status}`;
        const tag = IS_READER ? 'div' : 'button';
        topBox.innerHTML = `<${tag} ${IS_READER ? '' : 'type="button"'} class="hero-top ${top.effUrgency === 'high' ? 'is-high' : 'is-med'}" ${IS_READER ? '' : `onclick="${openOf(top)}"`}>
            <span class="hero-top-label">Le plus urgent</span>
            <span class="hero-top-title">${esc(nameOf(top))}</span>
            <span class="hero-top-meta">${reason && /retard/i.test(reason) ? `<span class="hero-top-badge">${esc(reason)}</span>` : `${when ? `<span class="hero-top-badge">${esc(when)}</span>` : ''}${reason && reason !== when ? `<span class="hero-top-reason">${esc(reason)}</span>` : ''}`}</span>
            <span class="hero-top-ctx">${esc(context)}</span>
            ${IS_READER ? '' : `<span class="hero-top-cta">${top.kind === 'cl' ? 'Ouvrir la checklist' : 'Ouvrir la fiche'} →</span>`}
          </${tag}>
          ${urgents.length > 1 ? `<div class="hero-then"><span>Ensuite :</span>${urgents.slice(1, 3).map(x => IS_READER ? `<span class="hero-then-item">${esc(nameOf(x))}</span>` : `<button type="button" class="hero-then-item" onclick="${openOf(x)}" title="${esc(nameOf(x))}">${esc(nameOf(x))}</button>`).join('')}${urgents.length > 3 && !IS_READER ? `<button type="button" class="hero-then-all" onclick="heroGo('urgent')">Tout voir →</button>` : ''}</div>` : ''}`;
        topBox.style.display = '';
      } else {
        topBox.innerHTML = '';
        topBox.style.display = 'none';
        let txt;
        if (entries.length) {
          const e = entries[0];
          txt = ["Rien d'urgent aujourd'hui.", `Prochaine échéance : ${e.label}, ${daysUntil(e.date) === 0 ? "aujourd'hui" : longDay(e.date)}.`];
        } else if (!visibleItems().length) {
          txt = 'Ajouter les premières fiches : contrats, matériel, demandes… Le bandeau indiquera chaque jour quoi traiter en premier.';
        } else {
          txt = "Rien d'urgent et aucune échéance à venir.";
        }
        sub.innerHTML = Array.isArray(txt) ? `<b>${esc(txt[0])}</b><span class="hero-next">${esc(txt[1])}</span>` : esc(txt);
      }

      chips.innerHTML = '';
      chips.style.display = 'none';
    }

    function renderHeroRail() {
      const rail = document.getElementById('heroRail');
      if (!showBudgets()) { rail.style.display = 'none'; return; }
      rail.style.display = '';
      const { P, rows } = computeBudgets();
      const lines = rows.filter(r => r.line.id !== '_none' && r.amount);
      const alerts = monthAlerts();
      if (!lines.length) {
        rail.innerHTML = `<div class="rail-title">Budgets <span>${esc(P.label)}</span></div>
          <div class="rail-empty"><span>Aucun budget défini pour ${esc(P.label)}.</span>
          ${isReadonly ? '' : '<button type="button" class="hero-chip" onclick="openBudgetModal()">Créer les familles</button>'}</div>`;
        return;
      }
      const rank = r => (alerts.some(a => a.line.id === r.line.id) ? 0 : r.level === 'high' ? 1 : r.level === 'med' ? 2 : 3);
      const sorted = [...lines].sort((a, b) => rank(a) - rank(b) || (a.rest / a.amount) - (b.rest / b.amount));
      const shown = sorted.slice(0, 3);
      const rest = lines.reduce((t, r) => t + r.rest, 0);
      const nAlert = lines.filter(r => rank(r) < 3).length;
      const outside = rows.find(r => r.line.id === '_none');
      const head = nAlert ? `${plural(nAlert, 'famille à surveiller', 'familles à surveiller')}` : 'Aucune famille en alerte';
      rail.innerHTML = `<div class="rail-title">Budgets <span>${esc(P.label)}</span></div>
        <div class="rail-head ${nAlert ? 'warn' : ''}">${esc(head)} · <b>${rest >= 0 ? fmtEur(rest) : '−' + fmtEur(-rest)}</b> disponibles</div>` +
        shown.map(r => {
          const scale = r.amount || 1;
          const al = alerts.find(a => a.line.id === r.line.id);
          const note = al ? `${fmtEur(al.over)} de dépassement ${al.period.kind === 'quarter' ? 'au ' + al.period.short : 'en ' + al.period.short}`
            : r.level === 'high' ? 'Budget annuel dépassé' : r.level === 'med' ? r.verdict.split(' :')[0] : `<b>${fmtEur(r.spent + r.engaged)}</b> consommés sur ${fmtEur(r.amount)}`;
          return `<div class="rail-row ${rank(r) < 3 ? 'keep' : ''}">
            <span>${esc(r.line.name)}</span>
            <b>${r.rest >= 0 ? fmtEur(r.rest) : '−' + fmtEur(-r.rest)}<small>${r.rest >= 0 ? 'restants' : 'de trop'}</small></b>
            <div class="track">${barSegments(r, scale)}<span class="pace" style="left:${(r.pace * 100).toFixed(1)}%"></span></div>
            <span class="sub ${rank(r) < 3 ? 'warn' : ''}">${note.startsWith('<b>') ? note : esc(note)}</span>
          </div>`;
        }).join('') +
        `<button type="button" class="rail-more" onclick="switchTab('budgets')">${lines.length > 3 ? `Voir les ${lines.length} familles` : 'Voir le détail'}${outside ? ` · ${fmtEur(outside.spent + outside.engaged)} hors famille` : ''} →</button>`;
    }

    // =====================================================================
    // v16 : annuaire des personnes — chaque fiche et chaque checklist RH pointe vers une personne par identifiant
    // =====================================================================
    function newPersonId() { newPersonId.seq = (newPersonId.seq || 0) + 1; return 'p_' + Date.now().toString(36) + newPersonId.seq.toString(36); }
    function peopleList() { return Array.isArray(state.config.people) ? state.config.people : []; }
    function personById(id) { return id ? peopleList().find(p => p.id === id) || null : null; }
    function personLabel(p) { return p ? p.name + (p.note ? ` (${p.note})` : '') : ''; }
    function checklistPersonName(cl) { return /^(on|off)boarding/i.test(cl.title) ? (cl.title.split('—')[1] || '').trim() : ''; }

    // Relie les fiches et checklists RH aux personnes de l'annuaire ; crée les personnes manquantes (idempotent)
    function linkPeople(st) {
      const cfg = st.config;
      cfg.people = Array.isArray(cfg.people) ? cfg.people.filter(p => p && p.id && p.name) : [];
      const find = name => cfg.people.filter(p => sameName(p.name, name));
      const ensure = name => {
        const m = find(name);
        if (m.length) return m[0];
        const p = { id: newPersonId(), name: String(name).trim(), note: '' };
        cfg.people.push(p);
        return p;
      };
      st.items.forEach(i => {
        if (!i.collab) { i.collabId = ''; return; }
        const cur = cfg.people.find(p => p.id === i.collabId);
        if (cur) { i.collab = cur.name; return; }
        i.collabId = ensure(i.collab).id;
      });
      st.checklists.forEach(cl => {
        const name = checklistPersonName(cl);
        if (!name) return;
        const cur = cfg.people.find(p => p.id === cl.personId);
        if (cur) return;
        cl.personId = ensure(name).id;
      });
      return st;
    }

    function samePerson(aId, aName, bId, bName) {
      if (aId && bId) return aId === bId;
      return sameName(aName, bName);
    }

    // Personnes dont l'offboarding est en cours
    function offboardingPeople() {
      return state.checklists
        .filter(c => /^offboarding/i.test(c.title) && c.tasks.some(t => !isTaskDone(t)))
        .map(c => ({ id: c.personId || '', name: checklistPersonName(c) }))
        .filter(p => p.id || p.name);
    }
    function offboardingNames() { return offboardingPeople().map(p => p.name); }
    function isLeaving(name, id) { return !!(name || id) && offboardingPeople().some(p => samePerson(p.id, p.name, id, name)); }

    // ---------- Champ « personne » du formulaire ----------
    function fillCollabField(id, name) {
      const sel = document.getElementById('itemCollabSel');
      const people = [...peopleList()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      sel.innerHTML = `<option value="">— Personne —</option>` + people.map(p => `<option value="${esc(p.id)}">${esc(personLabel(p))}</option>`).join('') + (isReadonly ? '' : `<option value="_new">＋ Nouvelle personne…</option>`);
      const p = personById(id) || (name ? peopleList().find(x => sameName(x.name, name)) : null);
      sel.value = p ? p.id : '';
      const inp = document.getElementById('itemCollab');
      inp.value = '';
      inp.style.display = 'none';
      newPersonHint();
    }
    function collabSelChanged() {
      const sel = document.getElementById('itemCollabSel');
      const inp = document.getElementById('itemCollab');
      inp.style.display = sel.value === '_new' ? 'block' : 'none';
      if (sel.value === '_new') inp.focus(); else { inp.value = ''; newPersonHint(); }
    }
    function collabFieldValue() {
      const sel = document.getElementById('itemCollabSel').value;
      if (sel === '_new') { const n = document.getElementById('itemCollab').value.trim(); return { id: n ? '_new' : '', name: n }; }
      const p = personById(sel);
      return p ? { id: p.id, name: p.name } : { id: '', name: '' };
    }
    // Crée la personne saisie dans « Nouvelle personne » au moment de l'enregistrement
    function resolveNewPerson(payload) {
      if (payload.collabId !== '_new') return;
      const same = peopleList().filter(p => sameName(p.name, payload.collab));
      if (same.length) {
        payload.collabId = same[0].id; payload.collab = same[0].name;
        setTimeout(() => toast(`Rattaché à ${personLabel(same[0])}, déjà dans l'annuaire`), 60);
        return;
      }
      const p = { id: newPersonId(), name: payload.collab, note: '' };
      state.config.people = [...peopleList(), p];
      payload.collabId = p.id;
    }
    function newPersonHint() {
      const el = document.getElementById('itemCollabHint');
      const v = document.getElementById('itemCollab').value.trim();
      const same = v ? peopleList().filter(p => sameName(p.name, v)) : [];
      el.textContent = same.length ? `${personLabel(same[0])} est déjà dans l'annuaire : la fiche lui sera rattachée. Pour un homonyme, le créer dans ⚙️ → Personnes avec un complément (service, site).` : '';
      el.style.display = same.length ? 'block' : 'none';
    }

    // Personne choisie pour une nouvelle checklist : libellé exact « Nom (complément) », sinon nom unique, sinon nouvelle personne
    function personForChecklist(text) {
      const exact = peopleList().find(p => personLabel(p) === text);
      if (exact) return exact;
      const m = peopleList().filter(p => sameName(p.name, text));
      if (m.length) return m[0];
      const p = { id: newPersonId(), name: text, note: '' };
      state.config.people = [...peopleList(), p];
      return p;
    }
    function renderPeopleSuggestions() {
      const dl = document.getElementById('collabSuggestions');
      if (dl) dl.innerHTML = [...peopleList()].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(p => `<option value="${esc(personLabel(p))}">`).join('');
    }

    // ---------- Annuaire (⚙️ → Personnes) ----------
    let peopleDraft = [];
    function personUsage(id) {
      return {
        items: state.items.filter(i => i.collabId === id).length,
        checklists: state.checklists.filter(c => c.personId === id).length
      };
    }
    function openPeopleModal() {
      if (isReadonly) return;
      peopleDraft = peopleList().map(p => ({ ...p, mergeInto: '' }));
      renderPeopleRows();
      document.getElementById('peopleModal').classList.add('open');
    }
    function syncPeopleDraft() {
      document.querySelectorAll('#peopleRows .pp-row').forEach((row, k) => {
        const p = peopleDraft[k];
        if (!p) return;
        p.name = row.querySelector('[data-f=name]').value.trim();
        p.note = row.querySelector('[data-f=note]').value.trim();
        p.mergeInto = row.querySelector('[data-f=merge]').value;
      });
    }
    function renderPeopleRows() {
      const sorted = peopleDraft.map((p, k) => ({ p, k }));
      const homonyms = new Set();
      peopleDraft.forEach((a, i) => peopleDraft.forEach((b, j) => { if (i < j && sameName(a.name, b.name) && (a.note || '') === (b.note || '')) { homonyms.add(a.id); homonyms.add(b.id); } }));
      document.getElementById('peopleRows').innerHTML = sorted.length ? sorted.map(({ p, k }) => {
        const u = personUsage(p.id);
        const used = [u.items ? plural(u.items, 'fiche', 'fiches') : '', u.checklists ? plural(u.checklists, 'checklist', 'checklists') : ''].filter(Boolean).join(' · ') || 'Aucune fiche';
        return `<div class="pp-row${homonyms.has(p.id) ? ' homonym' : ''}">
          <input type="text" class="form-control" data-f="name" value="${esc(p.name)}" aria-label="Nom" />
          <input type="text" class="form-control" data-f="note" value="${esc(p.note || '')}" placeholder="Complément (service, site)" aria-label="Complément" />
          <select class="form-control" data-f="merge" aria-label="Fusionner">
            <option value="">${esc(used)}</option>
            ${peopleDraft.filter(o => o.id !== p.id).map(o => `<option value="${esc(o.id)}" ${p.mergeInto === o.id ? 'selected' : ''}>Fusionner dans ${esc(personLabel(o))}</option>`).join('')}
          </select>
          <div class="pp-actions"><button type="button" class="btn btn-secondary btn-sm" onclick="openPerson('${esc(p.id)}')" title="Voir la fiche" aria-label="Voir la fiche">👤</button><button type="button" class="btn btn-secondary btn-sm" style="color: var(--danger-t);" onclick="removePerson(${k})" aria-label="Retirer">×</button></div>
        </div>`;
      }).join('') : '<p class="item-sub">Personne pour le moment. Les personnes s’ajoutent ici, ou directement depuis une fiche (« ＋ Nouvelle personne… »).</p>';
      document.getElementById('peopleHint').innerHTML = homonyms.size ? '⚠️ Des personnes portent le même nom : ajouter un complément (service, site…) pour les distinguer dans les listes.' : '';
    }
    function addPerson() {
      syncPeopleDraft();
      peopleDraft.push({ id: newPersonId(), name: '', note: '', mergeInto: '' });
      renderPeopleRows();
      const rows = document.querySelectorAll('#peopleRows .pp-row');
      rows[rows.length - 1].querySelector('[data-f=name]').focus();
    }
    function removePerson(k) {
      syncPeopleDraft();
      const p = peopleDraft[k];
      const u = personUsage(p.id);
      if (u.items || u.checklists) { toast(`${p.name} est encore lié${u.items + u.checklists > 1 ? '' : ''} à ${[u.items ? plural(u.items, 'fiche', 'fiches') : '', u.checklists ? plural(u.checklists, 'checklist', 'checklists') : ''].filter(Boolean).join(' et ')}. Le fusionner plutôt dans une autre personne.`); return; }
      peopleDraft.splice(k, 1);
      renderPeopleRows();
    }
    function savePeople() {
      syncPeopleDraft();
      const empty = peopleDraft.find(p => !p.name);
      if (empty) { toast('Chaque personne doit avoir un nom.'); return; }
      const merges = Object.fromEntries(peopleDraft.filter(p => p.mergeInto && p.mergeInto !== p.id).map(p => [p.id, p.mergeInto]));
      const target = id => { let t = id, guard = 0; while (merges[t] && guard++ < 20) t = merges[t]; return t; };
      const kept = peopleDraft.filter(p => !merges[p.id]).map(p => ({ id: p.id, name: p.name, note: p.note || '' }));
      const byId = Object.fromEntries(kept.map(p => [p.id, p]));
      let renamed = 0;
      state.items.forEach(i => {
        if (!i.collabId) return;
        const p = byId[target(i.collabId)];
        if (!p) return;
        if (i.collabId !== p.id || i.collab !== p.name) { i.collabId = p.id; i.collab = p.name; renamed++; }
      });
      state.checklists.forEach(cl => {
        if (!cl.personId) return;
        const p = byId[target(cl.personId)];
        if (!p) return;
        cl.personId = p.id;
        const prefix = cl.title.split('—')[0].trim();
        const t = `${prefix} — ${p.name}`;
        if (cl.title !== t) { cl.title = t; renamed++; }
      });
      state.config.people = kept;
      closeModal('peopleModal');
      saveState('Annuaire des personnes mis à jour');
      toast(renamed ? `Annuaire enregistré · ${plural(renamed, 'fiche ou checklist mise', 'fiches ou checklists mises')} à jour` : 'Annuaire enregistré');
    }

    // =====================================================================
    // v18 : exemple à explorer, import depuis Excel, avis des testeurs, export agenda
    // =====================================================================

    // ---------- Import depuis Excel (copier-coller ou CSV) ----------
    let importRows = null;
    let importMap = [];
    let lastImport = null;

    function openImportModal(type) {
      if (isReadonly) return;
      const sel = document.getElementById('impType');
      sel.innerHTML = Object.entries(TYPES).filter(([t]) => moduleOn(t)).map(([t, d]) => `<option value="${t}">${esc(d.full)}</option>`).join('');
      if (type && TYPES[type]) sel.value = type;
      document.getElementById('impText').value = '';
      document.getElementById('impFile').value = '';
      importRows = null; importMap = [];
      renderImport();
      document.getElementById('importModal').classList.add('open');
    }

    function parseDelimited(text) {
      text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
      if (!text.trim()) return [];
      const first = text.split('\n')[0];
      const delim = first.includes('\t') ? '\t' : ((first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',');
      const rows = [];
      let row = [], cell = '', q = false;
      for (let k = 0; k < text.length; k++) {
        const ch = text[k];
        if (q) {
          if (ch === '"') { if (text[k + 1] === '"') { cell += '"'; k++; } else q = false; }
          else cell += ch;
        } else if (ch === '"' && cell === '') q = true;
        else if (ch === delim) { row.push(cell); cell = ''; }
        else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += ch;
      }
      row.push(cell); rows.push(row);
      return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
    }

    function importTargets(type) {
      const def = typeDef(type);
      const t = [
        { k: 'name', label: 'Nom', syn: ['nom', 'name', 'libelle', 'designation', 'intitule', 'titre', 'article', 'produit', 'modele', 'objet', 'fiche'] },
        { k: 'category', label: 'Catégorie', syn: ['categorie', 'category', 'type', 'famille de produit'] },
        { k: 'status', label: 'Statut', syn: ['statut', 'status', 'etat du dossier', 'avancement'] },
        { k: 'site', label: 'Site', syn: ['site', 'bureau', 'ville', 'agence', 'localisation'] }
      ];
      if (def.collab || ['demandes', 'flotte', 'licences', 'acces'].includes(type)) t.push({ k: 'collab', label: def.collab ? def.collab.replace(' (optionnel)', '') : 'Personne', syn: ['personne', 'collaborateur', 'collaboratrice', 'utilisateur', 'utilisatrice', 'attribue a', 'titulaire', 'salarie', 'employe', 'demande par', 'responsable', 'conducteur', 'nom prenom', 'proprietaire'] });
      if (def.budget !== false) t.push(
        { k: 'cost', label: 'Montant (€)', syn: ['montant', 'prix', 'cout', 'cost', 'tarif', 'montant ht', 'montant ttc', 'loyer'] },
        { k: 'costPeriod', label: 'Périodicité', syn: ['periodicite', 'frequence', 'recurrence'] },
        { k: 'expenseDate', label: 'Date de dépense / début', syn: ['date', 'date de depense', 'date d achat', 'date de debut', 'debut', 'date de commande'] },
        { k: 'invoiceStatus', label: 'Facture', syn: ['facture', 'statut facture'] }
      );
      if (type === 'admin') t.push({ k: 'dueDate', label: 'Échéance', syn: ['echeance', 'date d echeance', 'fin', 'date de fin', 'fin de contrat', 'renouvellement'] }, { k: 'contact', label: 'Contact', syn: ['contact', 'fournisseur', 'prestataire', 'interlocuteur'] }, { k: 'noticeValue', label: 'Préavis (mois)', syn: ['preavis', 'preavis mois'] });
      if (type === 'licences') t.push({ k: 'licDueDate', label: 'Échéance', syn: ['echeance', 'renouvellement', 'date de renouvellement', 'fin'] }, { k: 'noticeValue', label: 'Préavis (mois)', syn: ['preavis'] });
      if (type === 'demandes') t.push({ k: 'location', label: 'Lieu', syn: ['lieu', 'emplacement', 'salle', 'etage'] }, { k: 'provider', label: 'Prestataire', syn: ['prestataire', 'fournisseur', 'intervenant'] });
      if (type === 'events') t.push({ k: 'eventDate', label: 'Date de l’événement', syn: ['date de l evenement', 'date evenement', 'jour'] }, { k: 'eventLocation', label: 'Lieu / canal', syn: ['lieu', 'canal'] }, { k: 'eventParticipants', label: 'Participants', syn: ['participants', 'nombre de participants', 'invites'] }, { k: 'eventBudget', label: 'Budget prévu (€)', syn: ['budget', 'budget prevu'] });
      (def.fields || []).filter(f => f.type !== 'select' || f.options).forEach(f => {
        const extra = { serial: ['n de serie', 'numero de serie', 'serial', 'sn', 'serie'], purchaseDate: ['date d achat', 'achat', 'debut de leasing', 'date de livraison'], leaseEnd: ['fin de leasing', 'fin de location', 'fin de contrat'], warrantyEnd: ['fin de garantie', 'garantie'], lessor: ['loueur', 'leaser'], mode: ['acquisition', 'achat ou location', 'mode'], lifeMonths: ['duree de vie'], condition: ['etat'], seatsBought: ['sieges', 'licences achetees', 'nombre de licences'], seatsUsed: ['utilises', 'licences utilisees'], qty: ['quantite', 'qte', 'stock'], min: ['seuil', 'minimum', 'stock mini'], unit: ['unite'], supplier: ['fournisseur'], ident: ['n de badge', 'numero de badge', 'badge', 'n de cle'], lastDate: ['dernier controle', 'derniere verification', 'date du dernier controle'], period: ['periodicite', 'frequence'], nextDate: ['prochain controle', 'prochaine echeance'], provider: ['organisme', 'prestataire'], landlord: ['bailleur', 'proprietaire'], due: ['echeance', 'fin', 'fin de contrat'], deadline: ['decision', 'date de decision'] }[f.k] || [];
        t.push({ k: 'x.' + f.k, label: f.label, syn: [norm(f.label), ...extra], fType: f.type });
      });
      t.push({ k: 'notes', label: 'Notes', syn: ['notes', 'note', 'commentaire', 'commentaires', 'remarques', 'description', 'observations'] });
      return t;
    }

    function guessTarget(header, targets, used) {
      const h = norm(header).replace(/[’'°.()\/€_-]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!h) return '';
      let best = '', score = 0;
      targets.forEach(t => {
        if (used.has(t.k)) return;
        [norm(t.label).replace(/[’'°.()\/€_-]/g, ' ').replace(/\s+/g, ' ').trim(), ...t.syn].forEach(s => {
          const sc = h === s ? 3 : (h.startsWith(s + ' ') || h.endsWith(' ' + s) || (s.length > 4 && h.includes(s))) ? 2 : 0;
          if (sc > score || (sc && sc === score && t.k.startsWith('x.') && !best.startsWith('x.'))) { score = sc; best = t.k; }
        });
      });
      return best;
    }

    function readImportFile(e) {
      const file = e.target.files[0];
      if (!file) return;
      if (/\.xlsx?$/i.test(file.name)) { toast('Enregistrer d’abord le fichier Excel en CSV (Fichier → Enregistrer sous → CSV), ou copier-coller les cellules.'); e.target.value = ''; return; }
      const reader = new FileReader();
      reader.onload = ev => {
        let txt = ev.target.result;
        if (txt.includes('\ufffd')) { const r2 = new FileReader(); r2.onload = e2 => { document.getElementById('impText').value = e2.target.result; analyseImport(); }; r2.readAsText(file, 'windows-1252'); return; }
        document.getElementById('impText').value = txt;
        analyseImport();
      };
      reader.readAsText(file, 'utf-8');
    }

    function analyseImport() {
      const rows = parseDelimited(document.getElementById('impText').value);
      if (rows.length < 2) { importRows = null; renderImport(rows.length === 1 ? 'Il faut la ligne de titres et au moins une ligne de données.' : ''); return; }
      importRows = rows;
      const type = document.getElementById('impType').value;
      const targets = importTargets(type);
      const used = new Set();
      importMap = rows[0].map(h => { const g = guessTarget(h, targets, used); if (g) used.add(g); return g; });
      renderImport();
    }

    function impTypeChanged() { if (importRows) analyseImport(); else renderImport(); }
    function setImportMap(k, v) { importMap[k] = v; renderImport(); }

    function parseImportDate(v) {
      v = String(v || '').trim();
      if (!v) return '';
      let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
      if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
      if (/^\d{5}$/.test(v)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5); return d.toISOString().slice(0, 10); }
      return null;
    }
    function parseImportNumber(v) {
      const s = String(v || '').replace(/[\s\u00a0\u202f€$]/g, '').replace(/[()]/g, '');
      if (!s || s === '-') return null;
      const n = parseFloat(s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s.replace(/,/g, ''));
      return isNaN(n) ? undefined : Math.abs(n);
    }

    function buildImportItems() {
      const type = document.getElementById('impType').value;
      const def = typeDef(type);
      const targets = importTargets(type);
      const statuses = getStatuses(type);
      const cats = catsOf(type);
      const skipDup = document.getElementById('impSkipDup').checked;
      const out = [], issues = { status: 0, dates: 0, numbers: 0, dup: 0, noName: 0, newCats: new Set() };
      const dupKey = DUP_KEY[type];
      importRows.slice(1).forEach(r => {
        const it = { type, x: {} };
        importMap.forEach((k, c) => {
          if (!k) return;
          const raw = (r[c] ?? '').trim();
          if (raw === '') return;
          const t = targets.find(x => x.k === k) || {};
          const isDate = /date|Date|due|deadline|leaseEnd|warrantyEnd|purchaseDate|lastDate|nextDate|chargesReg|handedAt|codeChanged|declared/.test(k) || t.fType === 'date';
          const isNum = ['cost', 'eventBudget', 'eventParticipants', 'noticeValue'].includes(k) || t.fType === 'number';
          let v = raw;
          if (isDate) { v = parseImportDate(raw); if (v === null) { issues.dates++; return; } }
          else if (isNum) { v = parseImportNumber(raw); if (v === undefined) { issues.numbers++; return; } }
          if (k.startsWith('x.')) it.x[k.slice(2)] = v; else it[k] = v;
        });
        if (!it.name) { issues.noName++; return; }
        if (it.status) {
          const st = statuses.find(s => sameName(s, it.status));
          if (st) it.status = st; else { issues.status++; it.status = ''; }
        }
        if (it.category) {
          const ct = cats.find(c => sameName(c, it.category));
          if (ct) it.category = ct; else issues.newCats.add(it.category);
        }
        if (it.costPeriod) it.costPeriod = ['Mensuel', 'Trimestriel', 'Annuel'].find(p => sameName(p, it.costPeriod) || norm(it.costPeriod).startsWith(norm(p).slice(0, 4))) || 'Ponctuel';
        if (it.noticeValue) it.noticeUnit = 'mois';
        if (it.site && !sitesList().some(s => sameName(s, it.site))) it._newSite = it.site;
        else if (it.site) it.site = sitesList().find(s => sameName(s, it.site));
        if (skipDup) {
          const pool = [...state.items.filter(i => i.type === type), ...out];
          const dup = dupKey && it.x[dupKey.k]
            ? pool.some(i => sameName(xv(i, dupKey.k), it.x[dupKey.k]))
            : pool.some(i => sameName(i.name, it.name) && sameName(i.collab || '', it.collab || ''));
          if (dup) { issues.dup++; return; }
        }
        out.push(it);
      });
      return { type, def, out, issues };
    }

    function renderImport(err) {
      const box = document.getElementById('impPreview');
      const btn = document.getElementById('impGo');
      if (!importRows) {
        box.innerHTML = err ? `<div class="be-warn">${esc(err)}</div>` : '';
        btn.style.display = 'none';
        return;
      }
      const type = document.getElementById('impType').value;
      const targets = importTargets(type);
      const head = importRows[0];
      const mapHtml = `<div class="imp-map">${head.map((h, k) => `<label class="be-f"><span>${esc(h || 'Colonne ' + (k + 1))} <small>${esc((importRows[1] || [])[k] || '')}</small></span>
        <select class="form-control" onchange="setImportMap(${k}, this.value)"><option value="">— Ignorer —</option>${targets.map(t => `<option value="${t.k}" ${importMap[k] === t.k ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>`).join('')}</div>`;
      const hasName = importMap.includes('name');
      let summary = '';
      if (!hasName) summary = '<div class="be-warn">Indiquer quelle colonne contient le <b>Nom</b> de chaque fiche.</div>';
      else {
        const { out, issues } = buildImportItems();
        const notes = [];
        if (issues.dup) notes.push(`${plural(issues.dup, 'ligne déjà présente ignorée', 'lignes déjà présentes ignorées')}`);
        if (issues.noName) notes.push(`${plural(issues.noName, 'ligne sans nom ignorée', 'lignes sans nom ignorées')}`);
        if (issues.status) notes.push(`${plural(issues.status, 'statut inconnu', 'statuts inconnus')} : remplacé${issues.status > 1 ? 's' : ''} par « ${esc(typeDef(type).defaultStatus || getStatuses(type)[0])} »`);
        if (issues.newCats.size) notes.push(`${plural(issues.newCats.size, 'nouvelle catégorie ajoutée', 'nouvelles catégories ajoutées')} : ${esc([...issues.newCats].slice(0, 4).join(', '))}${issues.newCats.size > 4 ? '…' : ''}`);
        if (issues.dates) notes.push(`${plural(issues.dates, 'date illisible laissée vide', 'dates illisibles laissées vides')}`);
        if (issues.numbers) notes.push(`${plural(issues.numbers, 'montant illisible laissé vide', 'montants illisibles laissés vides')}`);
        summary = `<div class="imp-sum"><b>${plural(out.length, 'fiche sera créée', 'fiches seront créées')}</b> dans ${esc(typeDef(type).full)}.${notes.length ? `<ul>${notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}</div>`;
        btn.textContent = `Importer ${plural(out.length, 'fiche', 'fiches')}`;
      }
      box.innerHTML = `<div class="be-sub">Correspondance des colonnes</div><p class="item-sub" style="margin:0;">Vérifier ce que l'outil a deviné. Sous chaque titre, un exemple tiré de la première ligne.</p>${mapHtml}${summary}`;
      btn.style.display = hasName ? '' : 'none';
    }

    function runImport() {
      if (!importRows || !importMap.includes('name')) return;
      const { type, def, out, issues } = buildImportItems();
      if (!out.length) { toast('Aucune nouvelle fiche à importer'); return; }
      const batch = 'imp_' + Date.now();
      const now = new Date().toISOString();
      const ck = catKeyOf(type);
      if (issues.newCats.size) state.config[ck] = [...catsOf(type), ...[...issues.newCats].filter(c => !catsOf(type).some(x => sameName(x, c)))];
      const newSites = [...new Set(out.map(i => i._newSite).filter(Boolean))];
      if (newSites.length) state.config.sites = [...sitesList(), ...newSites];
      out.forEach((it, k) => {
        delete it._newSite;
        Object.keys(it).forEach(key => { if (it[key] === '' || it[key] == null) delete it[key]; });
        state.items.push({
          id: Date.now() * 10 + k, category: catsOf(type)[0] || 'Autre', status: def.defaultStatus || getStatuses(type)[0],
          collab: '', site: '', urgency: 'none', cost: null, costPeriod: 'Ponctuel', expenseDate: '', invoiceStatus: '', invoiceNote: '', notes: '',
          offers: [], retained: -1, budgetLine: '', tasks: [], links: [],
          ...it, x: it.x, importBatch: batch, createdAt: now, updatedAt: now, statusChangedAt: now, invoiceUpdatedAt: it.invoiceStatus ? now : null
        });
      });
      lastImport = { batch, n: out.length, type, sites: newSites };
      linkPeople(state);
      closeModal('importModal');
      saveState(`Import de ${out.length} fiches`);
      switchTab(type);
      toastAction(`${plural(out.length, 'fiche importée', 'fiches importées')}${newSites.length ? ` · ${plural(newSites.length, 'site ajouté', 'sites ajoutés')}` : ''}`, 'Annuler', undoImport);
    }

    function undoImport() {
      if (!lastImport) return;
      const { batch, sites } = lastImport;
      state.items = state.items.filter(i => i.importBatch !== batch);
      if (sites.length) state.config.sites = sitesList().filter(s => !sites.includes(s) || state.items.some(i => i.site === s));
      lastImport = null;
      saveState('Import annulé');
      toast('Import annulé');
    }

    function toastAction(msg, label, fn) {
      const wrap = document.getElementById('toastWrap');
      const t = document.createElement('div');
      t.className = 'toast';
      t.innerHTML = `<span>${esc(msg)}</span>`;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'toast-btn'; b.textContent = label;
      b.onclick = () => { t.remove(); fn(); };
      t.appendChild(b);
      wrap.appendChild(t);
      setTimeout(() => t.remove(), 9000);
    }

    // ---------- Export agenda (.ics) ----------
    function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
    function icsFold(line) {
      const out = [];
      let cur = '';
      for (const ch of line) {
        if (new TextEncoder().encode(cur + ch).length > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch;
      }
      out.push(cur);
      return out.join('\r\n');
    }
    function icsEntries() {
      const today = toDateStr(new Date());
      const limit = addMonthsStr(today, 12);
      return calendarEntries().filter(e => e.date >= today && e.date <= limit);
    }
    async function exportIcs() {
      const entries = icsEntries();
      if (!entries.length) { toast('Aucune échéance à venir à exporter'); return; }
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
      const alarm = { notice: 14, due: 7, lic: 7, check: 7, renew: 14, event: 2, move: 2, step: 1 };
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Carnet de bord OM//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Carnet de bord OM'];
      entries.forEach(e => {
        const d = e.date.replace(/-/g, '');
        const end = addDaysStr(e.date, 1).replace(/-/g, '');
        const kind = (CAL_KINDS[e.kind] || {}).label || 'Échéance';
        const desc = [kind, typeDef(e.item.type).full, e.item.site ? 'Site : ' + e.item.site : '', e.item.collab ? (typeDef(e.item.type).collab || 'Personne') + ' : ' + e.item.collab : '', e.kind === 'notice' ? 'Dernier jour pour résilier ou renégocier.' : ''].filter(Boolean).join('\n');
        const uid = `oo-${e.item.id}-${e.kind}-${d}@office-ops`;
        lines.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${end}`,
          icsFold(`SUMMARY:${icsEscape((e.kind === 'notice' ? '⚠️ ' : '') + e.label)}`), icsFold(`DESCRIPTION:${icsEscape(desc)}`), 'TRANSP:TRANSPARENT',
          'BEGIN:VALARM', 'ACTION:DISPLAY', icsFold(`DESCRIPTION:${icsEscape(e.label)}`), `TRIGGER:-P${alarm[e.kind] || 7}D`, 'END:VALARM', 'END:VEVENT');
      });
      lines.push('END:VCALENDAR');
      const ok = await saveFile(`carnet-de-bord-om-agenda-${toDateStr(new Date())}.ics`, lines.join('\r\n') + '\r\n', 'text/calendar');
      if (ok) toast(`${plural(entries.length, 'échéance exportée', 'échéances exportées')} : ouvrir le fichier pour l'ajouter à l'agenda`);
    }

    // =====================================================================
    // v21 : fournisseurs, déplacements, notes de frais, QVT & RSE, décaissements à venir
    // =====================================================================

    // ---------- Fournisseurs : fiches qui citent ce fournisseur ----------
    function supplierLinks(sup) {
      const key = norm(sup.name || '').trim();
      if (key.length < 3) return [];
      const has = v => v && norm(String(v)).includes(key);
      return state.items.filter(i => i.type !== 'fournisseurs' && i.id !== sup.id && moduleOn(i.type) && (
        has(i.provider) || has(i.contact) || has(i.name) ||
        ['supplier', 'landlord', 'agency', 'insurer', 'carrier', 'provider', 'leaser'].some(k => has(xv(i, k))) ||
        (i.offers || []).some(o => has(o.provider))
      ));
    }
    function renderItemLinked(type, id) {
      const box = document.getElementById('itemLinked');
      if (!box) return;
      const sup = type === 'fournisseurs' && id ? state.items.find(i => i.id === id) : null;
      if (!sup) { box.style.display = 'none'; box.innerHTML = ''; return; }
      const links = supplierLinks(sup);
      box.style.display = '';
      box.innerHTML = `<label>Fiches qui citent ce fournisseur</label>` + (links.length
        ? `<div class="linked-list">${links.map(l => `<button type="button" class="linked-item" onclick="closeModal('itemModal'); openItemModal('${l.type}', ${Number(l.id)})"><span>${typeDef(l.type).icon || ''} ${esc(l.name)}</span><small>${esc(typeDef(l.type).label)} · ${esc(l.status)}${parseFloat(l.cost) ? ' · ' + fmtMoney(parseFloat(l.cost), itemCur(l)) + (isRecurring(l) ? ' ' + (PERIOD_WORD[l.costPeriod] || '') : '') : ''}</small></button>`).join('')}</div>`
        : `<p class="item-sub" style="margin:0;">Aucune fiche ne cite encore « ${esc(sup.name)} ». Indiquer ce nom dans le champ Prestataire ou Contact d'un contrat, d'une demande ou d'un devis pour les relier.</p>`);
    }
    function renderSupplierNames() {
      const dl = document.getElementById('supplierNames');
      if (!dl) return;
      dl.innerHTML = moduleOn('fournisseurs') ? state.items.filter(i => i.type === 'fournisseurs' && !isItemClosed(i)).map(i => `<option value="${esc(i.name)}">`).join('') : '';
    }

    // ---------- Décaissements à venir (90 jours) ----------
    function upcomingPayments(days = 90) {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const end = new Date(today); end.setDate(end.getDate() + days);
      const all = { start: new Date(2000, 0, 1), end: new Date(2100, 0, 1) };
      const out = [];
      visibleItems().forEach(i => {
        const def = typeDef(i.type);
        if (def.budget === false || isItemClosed(i) || !inMainCur(i)) return;
        if (isRecurring(i)) {
          if (NOT_YET.includes(i.status)) return;
          recurringPayments(i, today, end).forEach(d => out.push({ i, date: toDateStr(d), amount: parseFloat(i.cost), kind: 'Échéance' }));
          return;
        }
        let amount = parseFloat(i.cost) || 0;
        if (!amount && i.type === 'events') amount = parseFloat(i.eventBudget) || 0;
        if (!amount) return;
        const a = itemBudget(i, all);
        if (!a.engaged && !(a.spent && ['received', 'checked', 'gap'].includes(invoiceState(i))) && !(i.type === 'notes_frais' && i.status === 'Validée')) return;
        const raw = i.type === 'events' ? (i.eventDate || i.expenseDate) : (xv(i, 'date') || i.expenseDate || '');
        const date = raw && raw > toDateStr(today) ? raw : toDateStr(today);
        if (date > toDateStr(end)) return;
        const kind = i.type === 'notes_frais' ? 'À rembourser' : (a.spent ? 'Facture à payer' : 'Engagé');
        out.push({ i, date, amount, kind, late: !raw || raw < toDateStr(today) });
      });
      return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
    }
    function renderPaymentsCard() {
      const card = document.getElementById('paymentsCard');
      if (!card) return;
      if (!showBudgets()) { card.style.display = 'none'; return; }
      const list = upcomingPayments(90);
      card.style.display = '';
      const today = toDateStr(new Date());
      const tot = d => list.filter(p => p.date <= addDaysStr(today, d)).reduce((t, p) => t + p.amount, 0);
      document.getElementById('paymentsTotals').innerHTML = [30, 60, 90].map(d => `<div class="pay-tot"><span>Sous ${d} jours</span><b>${fmtEur(tot(d))}</b></div>`).join('');
      const shown = list.slice(0, 12);
      document.getElementById('paymentsList').innerHTML = list.length ? shown.map(p => {
        const fam = budgetLineFor(p.i);
        return `<div class="item-row clickable" onclick="openItemModal('${p.i.type}', ${Number(p.i.id)})">
          <div class="item-main"><span class="item-title">${esc(p.i.name)}</span>
          <span class="item-sub">${p.late ? 'Dès que possible' : formatDateFr(p.date)} · ${esc(p.kind)} · ${esc(fam ? fam.name : 'Hors famille')}${p.i.site ? ' · ' + esc(p.i.site) : ''}</span></div>
          <b class="pay-amt">${fmtEur(p.amount)}</b></div>`;
      }).join('') + (list.length > shown.length ? `<p class="item-sub" style="margin:8px 0 0;">… et ${plural(list.length - shown.length, 'autre paiement', 'autres paiements')}, dans l'export.</p>` : '')
        : '<div class="item-sub">Aucun paiement prévu dans les 90 prochains jours.</div>';
    }
    async function exportPayments() {
      const list = upcomingPayments(90);
      const head = ['Date', 'Fiche', 'Rubrique', 'Famille budgétaire', 'Site', 'Nature', 'Montant (€)'];
      const rows = list.map(p => { const f = budgetLineFor(p.i); return [p.late ? 'Dès que possible' : formatDateFr(p.date), p.i.name, typeDef(p.i.type).full, f ? f.name : 'Hors famille', p.i.site || '', p.kind, csvNumber(Math.round(p.amount * 100) / 100)]; });
      const txt = '﻿' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
      const ok = await saveFile(`carnet-de-bord-om-decaissements-${toDateStr(new Date())}.csv`, txt, 'text/csv');
      if (ok) toast('Décaissements exportés');
    }

    // =====================================================================
    // v22 : les 5 premiers pas affichés sur la Synthèse
    // =====================================================================
    function firstSteps() {
      const items = state.items.filter(i => !i.demo);
      const m = state.meta || {};
      const contracts = items.some(i => ['admin', 'bail', 'licences'].includes(i.type) && (i.dueDate || i.licDueDate || xv(i, 'due')));
      const checks = items.some(i => i.type === 'securite');
      return [
        { key: 'modules', done: !!m.setupDone, title: 'Choisir les rubriques', text: 'Garder seulement ce qui sert à l’entreprise. « Essentiel » est un bon départ.', btn: 'Ouvrir les modules', go: "openModulesModal()" },
        { key: 'sites', done: sitesList().length > 0 || !!m.noSites, title: 'Indiquer les sites', text: 'Paris, Lyon… pour filtrer listes, alertes et budgets par bureau. Ajuster aussi les catégories.', btn: 'Personnaliser', go: "document.getElementById('openCustomizeBtn').click()", skip: 'Un seul site' },
        { key: 'budget', done: budgetLines().some(l => lineAnnual(l) > 0), title: 'Créer les familles budgétaires', text: 'Le mois de début de l’année budgétaire, puis le montant et le rythme de chaque poste.', btn: 'Régler les familles', go: "openBudgetModal()" },
        { key: 'fiches', done: contracts && checks, title: 'Saisir les contrats et contrôles', text: `Les contrats en cours avec leur échéance et leur préavis${contracts ? ' ✓' : ''}, puis les contrôles de sécurité${checks ? ' ✓' : ''}. Une liste dans Excel ? L’importer.`, btn: contracts ? 'Ajouter les contrôles' : 'Ajouter un contrat', go: contracts ? "switchTab('securite')" : "switchTab('admin'); openItemModal('admin')", alt: 'Importer depuis Excel', altGo: `openImportModal('${contracts ? 'securite' : 'admin'}')` },
        HOSTED
          ? { key: 'save', done: true, title: 'Données synchronisées', text: 'Sur la page en ligne, tout est enregistré automatiquement.' }
          : autoSupported()
            ? { key: 'save', done: !!AUTO.handle, title: 'Activer la sauvegarde automatique', text: 'Choisir un fichier dans Google Drive : chaque modification y est enregistrée, sans y penser.', btn: 'Activer', go: 'autoCreate()', alt: 'Reprendre un fichier', altGo: 'autoOpenExisting()' }
            : { key: 'save', done: !!m.lastExportAt, title: 'Faire une première sauvegarde', text: 'Les données ne vivent que dans ce navigateur : les exporter régulièrement dans un fichier.', btn: 'Exporter une sauvegarde', go: 'exportAllData()' }
      ];
    }
    function firstStepsHtml() {
      const m = state.meta || {};
      if (IS_READER || isReadonly || m.stepsHidden || !m.setupDone) return '';
      const steps = firstSteps();
      const n = steps.filter(s => s.done).length;
      if (n === steps.length) return '';
      const next = steps.findIndex(s => !s.done);
      return `<div class="steps-card">
        <div class="steps-head"><div><h2>Premiers pas</h2><p class="item-sub">${n} étape${n > 1 ? 's' : ''} sur ${steps.length} · chaque étape se coche toute seule quand elle est faite.</p></div>
          <button type="button" class="link-btn" onclick="hideFirstSteps()">Masquer</button></div>
        <div class="steps-bar"><i style="width:${Math.round(n / steps.length * 100)}%; background:${pctColor(Math.round(n / steps.length * 100))};"></i></div>
        <ol class="steps-list">${steps.map((s, k) => `<li class="${s.done ? 'done' : ''}${k === next ? ' next' : ''}">
          <span class="step-dot">${s.done ? '✓' : k + 1}</span>
          <div class="step-body"><b>${esc(s.title)}</b><span>${esc(s.text)}</span>
          ${!s.done && s.btn ? `<div class="step-actions"><button type="button" class="btn ${k === next ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="${s.go}">${esc(s.btn)}</button>${s.alt ? `<button type="button" class="btn btn-secondary btn-sm" onclick="${s.altGo}">${esc(s.alt)}</button>` : ''}${s.skip ? `<button type="button" class="link-btn" onclick="skipStep('${s.key}')">${esc(s.skip)}</button>` : ''}</div>` : ''}</div>
        </li>`).join('')}</ol>
      </div>`;
    }
    function hideFirstSteps() {
      state.meta = { ...(state.meta || {}), stepsHidden: true };
      saveState(null, { noCount: true });
      toast('Premiers pas masqués');
    }
    function skipStep(key) {
      if (key === 'sites') state.meta = { ...(state.meta || {}), noSites: true };
      saveState(null, { noCount: true });
    }

    // =====================================================================
    // Sauvegarde automatique dans un fichier (Google Drive pour ordinateur, OneDrive…)
    // Le navigateur garde l'accès au fichier choisi ; chaque modification y est écrite.
    // =====================================================================
    const AUTO = { handle: null, perm: 'none', timer: null, writing: false, lastAt: null, stamp: 0, conflict: false, error: '' };
    function autoSupported() {
      let framed = false;
      try { framed = window.top !== window; } catch (e) { framed = true; }
      return !IS_READER && !IS_DEMO && !HOSTED && !framed && typeof window.showSaveFilePicker === 'function' && 'indexedDB' in window;
    }
    function autoActive() { return !!AUTO.handle && AUTO.perm === 'granted' && !AUTO.conflict; }
    function autoIdb(mode, fn) {
      return new Promise((resolve, reject) => {
        const rq = indexedDB.open('office_ops_files', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('h');
        rq.onerror = () => reject(rq.error);
        rq.onsuccess = () => {
          let tx, r;
          try { tx = rq.result.transaction('h', mode); r = fn(tx.objectStore('h')); } catch (e) { reject(e); return; }
          tx.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
          tx.onerror = () => reject(tx.error);
        };
      });
    }
    async function autoInit() {
      if (!autoSupported()) return;
      try {
        const h = await autoIdb('readonly', s => s.get('backup'));
        if (!h) return;
        AUTO.handle = h;
        AUTO.stamp = (state.meta && state.meta.autoStamp) || 0;
        AUTO.perm = await h.queryPermission({ mode: 'readwrite' });
        if (AUTO.perm === 'granted') await autoCheckThenWrite();
      } catch (e) { AUTO.handle = null; }
      renderAll();
    }
    // Premier lien : crée un nouveau fichier de sauvegarde
    async function autoCreate() {
      if (!autoSupported()) return autoUnsupported();
      let h;
      try {
        h = await window.showSaveFilePicker({ suggestedName: 'Carnet de bord OM - donnees.json', types: [{ description: 'Sauvegarde Carnet de bord OM', accept: { 'application/json': ['.json'] } }] });
      } catch (e) { return; }
      await autoLink(h);
      AUTO.stamp = 0;
      await autoWrite(true);
      toast(`Sauvegarde automatique activée dans « ${h.name} »`, 4000);
    }
    // Sur un autre ordinateur : reprendre un fichier existant (et ses données)
    async function autoOpenExisting() {
      if (!autoSupported()) return autoUnsupported();
      let h;
      try {
        [h] = await window.showOpenFilePicker({ types: [{ description: 'Sauvegarde Carnet de bord OM', accept: { 'application/json': ['.json'] } }] });
      } catch (e) { return; }
      let parsed;
      try {
        parsed = JSON.parse(await (await h.getFile()).text());
        if (!parsed || !parsed.config || !Array.isArray(parsed.items)) throw new Error('format');
      } catch (e) { toast("Ce fichier n'est pas une sauvegarde Carnet de bord OM."); return; }
      if (!(await h.requestPermission({ mode: 'readwrite' }).catch(() => 'denied') === 'granted')) { toast("L'accès au fichier n'a pas été autorisé."); return; }
      const mine = state.items.length + state.checklists.length;
      if (mine && !(await askConfirm(`Remplacer les données de ce navigateur par celles du fichier « ${h.name} » (${parsed.items.length} fiches) ? Ensuite, chaque modification sera enregistrée dans ce fichier.`, { okLabel: 'Remplacer et activer' }))) return;
      await autoLink(h);
      autoLoadParsed(parsed, (await h.getFile()).lastModified);
      toast(`Données reprises depuis « ${h.name} » · sauvegarde automatique activée`, 4000);
    }
    function autoLoadParsed(parsed, stamp) {
      state = normalizeState(parsed);
      state.meta = { ...(state.meta || {}), demo: false, changes: 0, lastExportAt: new Date().toISOString(), autoStamp: stamp };
      AUTO.stamp = stamp; AUTO.conflict = false; AUTO.lastAt = new Date();
      store.set(STORAGE_KEY, JSON.stringify(state));
      renderAll();
    }
    async function autoLink(h) {
      AUTO.handle = h; AUTO.perm = 'granted'; AUTO.conflict = false; AUTO.error = '';
      try { await autoIdb('readwrite', s => s.put(h, 'backup')); } catch (e) {}
    }
    // Après un rechargement, le navigateur redemande l'accès : un clic suffit
    async function autoResume() {
      if (!AUTO.handle) return;
      AUTO.perm = await AUTO.handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied');
      if (AUTO.perm === 'granted') { await autoCheckThenWrite(); toast('Sauvegarde automatique reprise'); }
      renderAll();
    }
    async function autoStop() {
      if (!(await askConfirm('Arrêter la sauvegarde automatique ? Le fichier reste dans le Drive, il ne sera simplement plus mis à jour.', { okLabel: 'Arrêter', danger: false }))) return;
      AUTO.handle = null; AUTO.perm = 'none'; AUTO.conflict = false;
      try { await autoIdb('readwrite', s => s.delete('backup')); } catch (e) {}
      renderAll();
    }
    function autoUnsupported() {
      toast('La sauvegarde automatique fonctionne avec Chrome ou Edge sur ordinateur. Ailleurs, utiliser Exporter.', 5000);
    }
    // Le fichier a-t-il été modifié depuis un autre ordinateur ?
    async function autoCheckThenWrite() {
      try {
        const f = await AUTO.handle.getFile();
        if (AUTO.stamp && f.lastModified > AUTO.stamp + 2000 && f.size > 0) { AUTO.conflict = true; renderAll(); return; }
      } catch (e) {}
      if (unsavedCount() || !AUTO.stamp) await autoWrite(true);
    }
    function autoQueue() {
      if (!autoActive()) return;
      clearTimeout(AUTO.timer);
      AUTO.timer = setTimeout(() => autoWrite(), 1200);
    }
    async function autoWrite(force) {
      if (!AUTO.handle || AUTO.perm !== 'granted' || AUTO.conflict || AUTO.writing) return;
      AUTO.writing = true;
      try {
        if (!force && AUTO.stamp) {
          const f = await AUTO.handle.getFile();
          if (f.lastModified > AUTO.stamp + 2000 && f.size > 0) { AUTO.conflict = true; AUTO.writing = false; renderAll(); return; }
        }
        const now = new Date();
        state.meta = { ...(state.meta || {}), lastExportAt: now.toISOString(), changes: 0 };
        const w = await AUTO.handle.createWritable();
        await w.write(JSON.stringify(state, null, 2));
        await w.close();
        AUTO.stamp = (await AUTO.handle.getFile()).lastModified;
        state.meta.autoStamp = AUTO.stamp;
        store.set(STORAGE_KEY, JSON.stringify(state));
        AUTO.lastAt = now; AUTO.error = '';
      } catch (e) {
        AUTO.error = "Écriture impossible dans le fichier : vérifier que Google Drive est bien lancé.";
        if (e && e.name === 'NotAllowedError') AUTO.perm = 'prompt';
      }
      AUTO.writing = false;
      renderAutoSave(); renderNotices();
    }
    async function autoReloadFromFile() {
      try {
        const f = await AUTO.handle.getFile();
        autoLoadParsed(JSON.parse(await f.text()), f.lastModified);
        toast('Données rechargées depuis le fichier');
      } catch (e) { toast('Lecture du fichier impossible.'); }
    }
    async function autoOverwrite() {
      if (!(await askConfirm('Écraser le fichier avec les données de ce navigateur ? Les modifications faites ailleurs seront perdues.', { okLabel: 'Écraser' }))) return;
      AUTO.conflict = false;
      await autoWrite(true);
      toast('Fichier mis à jour');
    }
    function autoNoticeHtml() {
      if (!AUTO.handle || IS_READER || HOSTED) return '';
      if (AUTO.conflict) return `<div class="notice-bar"><span>☁️ Le fichier « ${esc(AUTO.handle.name)} » a été modifié depuis un autre ordinateur. La sauvegarde automatique est en pause pour ne rien écraser.</span><span style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn btn-primary btn-sm" onclick="autoReloadFromFile()">Charger le fichier</button><button type="button" class="btn btn-secondary btn-sm" onclick="autoOverwrite()">Garder ce navigateur</button></span></div>`;
      if (AUTO.perm !== 'granted') return `<div class="notice-bar info"><span>☁️ Sauvegarde automatique en attente : le navigateur demande une autorisation pour écrire dans « ${esc(AUTO.handle.name)} ».</span><button type="button" class="btn btn-primary btn-sm" onclick="autoResume()">Reprendre la sauvegarde</button></div>`;
      if (AUTO.error) return `<div class="notice-bar"><span>☁️ ${esc(AUTO.error)}</span><button type="button" class="btn btn-primary btn-sm" onclick="autoWrite(true)">Réessayer</button></div>`;
      return '';
    }
    function renderAutoSave() {
      // Désactivé : on utilise notre propre système de backup local
      return;
      const box = document.getElementById('autoSaveBox');
      if (!box) return;
      const row = box.closest('.item-row');
      if (row) row.style.display = (IS_READER || HOSTED || IS_DEMO) ? 'none' : '';
      const sub = document.getElementById('autoSaveInfo');
      if (!autoSupported()) {
        sub.textContent = 'Disponible avec Chrome ou Edge sur ordinateur. Dans ce navigateur, utiliser Exporter.';
        box.innerHTML = '';
        return;
      }
      if (!AUTO.handle) {
        sub.textContent = 'Chaque modification est enregistrée dans un fichier de Google Drive.';
        box.innerHTML = `<button type="button" class="btn btn-primary" onclick="autoCreate()">Activer</button><button type="button" class="btn btn-secondary" onclick="autoOpenExisting()">Reprendre un fichier</button>`;
        return;
      }
      const when = AUTO.lastAt ? 'dernier enregistrement à ' + AUTO.lastAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'activée';
      sub.textContent = `Fichier « ${AUTO.handle.name} » · ${AUTO.conflict ? 'en pause (modifié ailleurs)' : AUTO.perm === 'granted' ? when : 'en attente d’autorisation'}.`;
      box.innerHTML = `${AUTO.perm !== 'granted' ? '<button type="button" class="btn btn-primary" onclick="autoResume()">Reprendre</button>' : ''}<button type="button" class="btn btn-secondary" onclick="autoStop()">Arrêter</button>`;
    }

    // Photo du bandeau : recadrée en carré et réduite, pour rester légère dans les sauvegardes
    function pickHeroPhoto() {
      if (isReadonly || IS_READER) return;
      document.getElementById('heroPhotoInput').click();
    }
    function heroPhotoChosen(e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) { toast('Choisir une image (JPG, PNG…).'); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const size = 256, side = Math.min(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas');
        c.width = c.height = size;
        c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        state.config.heroPhoto = c.toDataURL('image/jpeg', 0.85);
        saveState(null, { noCount: false });
        syncPhotoPreview();
        toast('Photo ajoutée au bandeau');
      };
      img.onerror = () => { URL.revokeObjectURL(url); toast("Cette image n'a pas pu être lue."); };
      img.src = url;
    }
    function removeHeroPhoto() {
      if (!state.config.heroPhoto) return;
      state.config.heroPhoto = '';
      saveState(null);
      syncPhotoPreview();
      toast('Photo retirée');
    }
    function syncPhotoPreview() {
      const pv = document.getElementById('cfgPhotoPreview');
      if (!pv) return;
      const photo = state.config.heroPhoto || '';
      pv.style.backgroundImage = photo ? `url("${photo}")` : '';
      pv.textContent = photo ? '' : '';
      document.getElementById('cfgPhotoRemove').style.display = photo ? '' : 'none';
    }

    // =====================================================================
    // v23 : checklists datées (date de référence, responsables), fiche personne,
    // reports à une date, priorités de la semaine
    // =====================================================================
    const OWNERS = ['OM', 'RH', 'Manager', 'IT', 'Référent', 'Direction', 'Compta'];
    const CONTRACTS = ['CDI', 'CDD', 'Alternance', 'Stage', 'Freelance'];
    const CL_KINDS = { onboarding: 'Onboarding', offboarding: 'Offboarding', demenagement: 'Déménagement', fournisseur: 'Renouvellement', absence: 'Départ en congés / semaine d’école', affichages: 'Affichages obligatoires', rgpd: 'RGPD & cybersécurité', vierge: 'Checklist' };
    const REF_LABEL = { onboarding: "Date d'arrivée", offboarding: 'Dernier jour', demenagement: 'Date du déménagement', fournisseur: 'Date limite de préavis', absence: 'Premier jour d’absence' };
    function refLabel(kind) { return REF_LABEL[kind] || 'Date de référence'; }
    function newTaskId() { newTaskId.seq = (newTaskId.seq || 0) + 1; return 't_' + Date.now().toString(36) + newTaskId.seq.toString(36) + Math.random().toString(36).slice(2, 5); }
    function checklistKind(cl) {
      const kinds = ['onboarding', 'offboarding', 'demenagement', 'fournisseur', 'absence', 'affichages', 'rgpd', 'vierge'];
      if (cl.kind && kinds.includes(cl.kind)) return cl.kind;
      const k = String(cl.id || '').split('_')[0];
      if (kinds.includes(k)) return k;
      if (/^onboarding/i.test(cl.title || '')) return 'onboarding';
      if (/^offboarding/i.test(cl.title || '')) return 'offboarding';
      return 'vierge';
    }
    function ensureChecklistMeta(st) {
      (st.checklists || []).forEach(cl => {
        cl.kind = checklistKind(cl);
        cl.tasks = (Array.isArray(cl.tasks) ? cl.tasks : []).filter(t => t).map(t => typeof t === 'string' ? { text: t, done: false, recurrence: 'once' } : t);
        cl.tasks.forEach(t => { if (!t.id) t.id = newTaskId(); });
      });
    }

    // Échéance lue dans l'intitulé : « J-15 : … », « J-30 à J-15 : … », « Jour J : … », « Semaine 1 : … », « M-6 : … », « S-1 : … », « PE (J-15 avant fin) : … »
    function parseOffset(text) {
      const s = String(text || '').trim().replace(/−/g, '-');
      let m;
      if (/^PE\b/i.test(s)) { m = s.match(/J\s*-\s*(\d+)/); return { anchor: 'pe', offset: m ? -Number(m[1]) : 0 }; }
      if ((m = s.match(/^J\s*([+-])\s*(\d+)(?:\s*(?:à|→)\s*J\s*([+-])\s*(\d+))?/))) {
        const sg = x => (x === '+' ? 1 : -1);
        return m[3] ? { offset: sg(m[3]) * Number(m[4]) } : { offset: sg(m[1]) * Number(m[2]) };
      }
      if (/^(Jour J|J\s*:)/i.test(s)) return { offset: 0 };
      if ((m = s.match(/^Semaine\s*(\d+)/i))) return { offset: 7 * Number(m[1]) - 3 };
      if ((m = s.match(/^S\s*([+-])\s*(\d+)\b/))) return { offset: (m[1] === '+' ? 1 : -1) * 7 * Number(m[2]) };
      if ((m = s.match(/^M\s*([+-])\s*(\d+)\b/))) return { offset: (m[1] === '+' ? 1 : -1) * Number(m[2]), unit: 'm' };
      return null;
    }
    function hasOwnOffset(t) { return t.offset !== undefined && t.offset !== null && t.offset !== '' && !isNaN(Number(t.offset)); }
    function taskDue(cl, t) {
      if (t.due) return t.due;
      if (t.recurrence && t.recurrence !== 'once') return null;
      const p = parseOffset(t.text) || {};
      const offset = hasOwnOffset(t) ? Number(t.offset) : p.offset;
      if (offset == null || isNaN(offset)) return null;
      const base = (t.anchor || p.anchor) === 'pe' ? cl.peDate : cl.refDate;
      if (!base) return null;
      return !hasOwnOffset(t) && p.unit === 'm' ? addMonthsStr(base, offset) : addDaysStr(base, offset);
    }
    function dueText(d) { return d < 0 ? `En retard de ${plural(-d, 'jour', 'jours')}` : d === 0 ? "Aujourd'hui" : d === 1 ? 'Demain' : `Dans ${d} j`; }
    function todayStr() { return toDateStr(new Date()); }
    function isSnoozed(x) { return !!(x && x.snoozeUntil && x.snoozeUntil > todayStr()); }

    // Étapes de checklist en retard ou à faire sous 7 jours
    function checklistAlerts(includeSnoozed = false) {
      if (!tabVisible('checklists')) return [];
      const out = [];
      state.checklists.forEach((cl, cIdx) => {
        (cl.tasks || []).forEach((t, tIdx) => {
          if (isTaskDone(t)) return;
          const due = taskDue(cl, t);
          if (!due) return;
          const d = daysUntil(due);
          if (d > 7) return;
          const snoozed = isSnoozed(t);
          if (snoozed && !includeSnoozed) return;
          out.push({ kind: 'task', key: 't:' + t.id, cl, cIdx, t, tIdx, due, d, snoozed, dueRef: due, effUrgency: d <= 1 ? 'high' : 'med', badgeText: dueText(d) });
        });
      });
      return out.sort((a, b) => a.due.localeCompare(b.due));
    }

    // Tout ce qui est à traiter : fiches et étapes de checklist, les plus urgentes d'abord
    function allUrgent() {
      const order = { high: 1, med: 2, low: 3 };
      const items = getUrgentEntries().map(x => ({ ...x, kind: 'item', key: 'i:' + x.item.id }));
      const byCl = {};
      checklistAlerts().forEach(x => { (byCl[x.cIdx] = byCl[x.cIdx] || []).push(x); });
      const groups = Object.values(byCl).map(list => {
        const late = list.filter(x => x.d < 0).length;
        const first = list[0];
        const high = list.some(x => x.d <= 1);
        return { kind: 'cl', cl: first.cl, cIdx: first.cIdx, steps: list, late, due: first.due, dueRef: first.due, effUrgency: high ? 'high' : 'med',
          badgeText: late ? plural(late, 'étape en retard', 'étapes en retard') : plural(list.length, 'étape cette semaine', 'étapes cette semaine') };
      });
      return [...items, ...groups].sort((a, b) => (order[a.effUrgency] - order[b.effUrgency]) || (a.dueRef || '9999').localeCompare(b.dueRef || '9999'));
    }

    // ---------- Retrouver une fiche ou une étape à partir de sa clé ----------
    function findByKey(key) {
      if (!key) return null;
      if (key.startsWith('i:')) {
        const item = state.items.find(i => String(i.id) === key.slice(2));
        return item ? { kind: 'item', item } : null;
      }
      if (key.startsWith('t:')) {
        for (let cIdx = 0; cIdx < state.checklists.length; cIdx++) {
          const cl = state.checklists[cIdx];
          const tIdx = (cl.tasks || []).findIndex(t => t.id === key.slice(2));
          if (tIdx >= 0) return { kind: 'task', cl, cIdx, t: cl.tasks[tIdx], tIdx };
        }
      }
      return null;
    }
    function keyTarget(r) { return r.kind === 'item' ? r.item : r.t; }
    function keyLabel(r) { return r.kind === 'item' ? r.item.name : r.t.text; }
    function itemSettled(i) { return isItemDone(i) && !deadlineInfo(i) && !moduleAlert(i); }
    function keyDone(r) { return r.kind === 'item' ? itemSettled(r.item) : isTaskDone(r.t); }
    function keyOpen(key) {
      const r = findByKey(key);
      if (!r) return;
      if (r.kind === 'item') openItemModal(r.item.type, r.item.id);
      else openChecklist(r.cIdx);
    }
    function keyHardDate(r) {
      if (r.kind === 'task') return taskDue(r.cl, r.t);
      const info = deadlineInfo(r.item);
      const leave = r.item.collab ? leavingInfo(r.item.collab, r.item.collabId) : null;
      const dates = [info && info.ref, leave && moduleAlert(r.item) && leave.date].filter(Boolean).sort();
      return dates[0] || null;
    }

    // ---------- Reporter à une date ----------
    let snoozeKey = null;
    function openSnooze(key) {
      if (isReadonly) return;
      const r = findByKey(key);
      if (!r) return;
      snoozeKey = key;
      const target = keyTarget(r);
      document.getElementById('snoozeWhat').textContent = keyLabel(r);
      const mon = new Date(); mon.setDate(mon.getDate() + ((8 - mon.getDay()) % 7 || 7));
      const picks = [['Demain', addDaysStr(todayStr(), 1)], ['Lundi prochain', toDateStr(mon)], ['Dans 1 semaine', addDaysStr(todayStr(), 7)], ['Dans 2 semaines', addDaysStr(todayStr(), 14)]];
      document.getElementById('snoozeQuick').innerHTML = picks.map(([l, d]) => `<button type="button" class="chip" onclick="document.getElementById('snoozeDate').value='${d}'; snoozeCheck();">${l}</button>`).join('');
      const inp = document.getElementById('snoozeDate');
      inp.min = addDaysStr(todayStr(), 1);
      inp.value = addDaysStr(todayStr(), 1);
      document.getElementById('snoozeCount').textContent = target.snoozeCount >= 2
        ? `Déjà reporté ${target.snoozeCount} fois. Peut-être à déléguer, à simplifier ou à abandonner plutôt qu'à reporter encore ?` : '';
      document.getElementById('snoozeCount').style.display = target.snoozeCount >= 2 ? '' : 'none';
      snoozeCheck();
      document.getElementById('snoozeModal').classList.add('open');
    }
    function snoozeCheck() {
      const r = findByKey(snoozeKey);
      const warn = document.getElementById('snoozeWarn');
      const v = document.getElementById('snoozeDate').value;
      const hard = r ? keyHardDate(r) : null;
      const late = hard && v && v > hard;
      warn.style.display = late ? '' : 'none';
      if (late) warn.textContent = `Attention : l'échéance tombe le ${formatDateFr(hard)}, avant la date choisie.`;
    }
    function confirmSnooze() {
      const r = findByKey(snoozeKey);
      const v = document.getElementById('snoozeDate').value;
      if (!r || !v) return;
      if (v <= todayStr()) { toast('Choisir une date à partir de demain.'); return; }
      const target = keyTarget(r);
      target.snoozeUntil = v;
      target.snoozeCount = (target.snoozeCount || 0) + 1;
      if (r.kind === 'item') target.updatedAt = new Date().toISOString();
      closeModal('snoozeModal');
      saveState(`« ${keyLabel(r)} » reporté au ${v}`);
      toast(`Reporté au ${formatDateFr(v)}`);
    }
    function unsnooze(key) {
      if (isReadonly) return;
      const r = findByKey(key);
      if (!r) return;
      delete keyTarget(r).snoozeUntil;
      saveState();
      toast('De retour dans la liste');
    }
    function snoozedList() {
      const out = [];
      visibleItems().forEach(i => { if (!isItemClosed(i) && isSnoozed(i)) out.push({ key: 'i:' + i.id, label: i.name, sub: (POLES.find(p => p.type === i.type) || {}).label || '', until: i.snoozeUntil, count: i.snoozeCount || 0 }); });
      if (tabVisible('checklists')) state.checklists.forEach(cl => (cl.tasks || []).forEach(t => {
        if (!isTaskDone(t) && isSnoozed(t)) out.push({ key: 't:' + t.id, label: t.text, sub: cl.title, until: t.snoozeUntil, count: t.snoozeCount || 0 });
      }));
      return out.sort((a, b) => a.until.localeCompare(b.until));
    }
    function oftenSnoozed() {
      const out = [];
      visibleItems().forEach(i => { if (!isItemClosed(i) && !itemSettled(i) && (i.snoozeCount || 0) >= 3) out.push({ label: i.name, n: i.snoozeCount }); });
      state.checklists.forEach(cl => (cl.tasks || []).forEach(t => { if (!isTaskDone(t) && (t.snoozeCount || 0) >= 3) out.push({ label: `${t.text} (${cl.title})`, n: t.snoozeCount }); }));
      return out;
    }

    // ---------- Priorités de la semaine (5 au plus) ----------
    const FOCUS_MAX = 5;
    function mondayStr(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return toDateStr(x); }
    function focusState() {
      const wk = mondayStr();
      let f = state.config.focus;
      if (!f || typeof f !== 'object') f = { week: wk, keys: [] };
      if (f.week !== wk) {
        const left = (f.keys || []).filter(k => { const r = findByKey(k); return r && !keyDone(r); });
        f = { week: wk, keys: [], prev: left.length ? { week: f.week, keys: left } : null };
        state.config.focus = f;
      }
      f.keys = (f.keys || []).filter(k => findByKey(k));
      return f;
    }
    function isPinned(key) { return focusState().keys.includes(key); }
    function togglePin(key) {
      if (isReadonly) return;
      const f = focusState();
      if (f.keys.includes(key)) f.keys = f.keys.filter(k => k !== key);
      else {
        if (f.keys.length >= FOCUS_MAX) { toast(`${FOCUS_MAX} priorités au plus : en retirer une avant d'en ajouter une autre.`, 3600); return; }
        f.keys.push(key);
      }
      state.config.focus = f;
      saveState(null, { noCount: false });
    }
    function resumeFocus() {
      const f = focusState();
      if (!f.prev) return;
      f.keys = [...new Set([...f.keys, ...f.prev.keys])].filter(k => findByKey(k)).slice(0, FOCUS_MAX);
      f.prev = null;
      state.config.focus = f;
      saveState();
    }
    function dropPrevFocus() {
      const f = focusState();
      f.prev = null;
      state.config.focus = f;
      saveState();
    }
    function pinBtn(key) {
      if (isReadonly) return '';
      const on = isPinned(key);
      return `<button type="button" class="pin-btn ${on ? 'on' : ''}" onclick="event.preventDefault(); event.stopPropagation(); togglePin('${key}')" title="${on ? 'Retirer des priorités de la semaine' : 'Ajouter aux priorités de la semaine'}" aria-label="${on ? 'Retirer des priorités de la semaine' : 'Ajouter aux priorités de la semaine'}">📌</button>`;
    }
    function snoozeBtn(key) {
      if (isReadonly) return '';
      return `<button type="button" class="pin-btn" onclick="event.preventDefault(); event.stopPropagation(); openSnooze('${key}')" title="Reporter à une date" aria-label="Reporter à une date">⏸️<span class="lb">Reporter</span></button>`;
    }
    function renderFocus() {
      const box = document.getElementById('focusCard');
      if (!box) return;
      const f = focusState();
      const rows = f.keys.map(k => ({ k, r: findByKey(k) })).filter(x => x.r);
      if (isReadonly && !rows.length) { box.innerHTML = ''; return; }
      const done = rows.filter(x => keyDone(x.r)).length;
      const prevN = f.prev && !isReadonly ? f.prev.keys.filter(k => { const r = findByKey(k); return r && !keyDone(r); }).length : 0;
      box.innerHTML = `<div class="card" style="margin-bottom:18px;">
        <div class="section-head" style="margin-bottom:12px;">
          <div><h2>Priorités de la semaine</h2>
          <p>${rows.length ? `${done} sur ${rows.length} terminée${done > 1 ? 's' : ''} · semaine du ${formatDateFr(f.week)}` : `Jusqu'à ${FOCUS_MAX} sujets choisis pour la semaine : les épingler avec 📌 dans les listes.`}</p></div>
        </div>
        ${prevN ? `<div class="notice-bar info" style="margin-bottom:12px;"><span>${plural(prevN, 'priorité de la semaine dernière n’est pas terminée', 'priorités de la semaine dernière ne sont pas terminées')}.</span><span style="display:flex; gap:8px; flex-wrap:wrap;"><button type="button" class="btn btn-primary btn-sm" onclick="resumeFocus()">Les reprendre</button><button type="button" class="btn btn-secondary btn-sm" onclick="dropPrevFocus()">Repartir de zéro</button></span></div>` : ''}
        <div class="item-list">${rows.map(({ k, r }) => {
          const d = keyDone(r);
          const sub = (r.kind === 'item' ? `${(POLES.find(p => p.type === r.item.type) || {}).label || ''} · ${r.item.status}` : `${r.cl.title}${r.t.owner ? ' · ' + r.t.owner : ''}${taskDue(r.cl, r.t) ? ' · ' + formatDateFr(taskDue(r.cl, r.t)) : ''}`)
            + (isSnoozed(keyTarget(r)) ? ` · ⏸️ reporté au ${formatDateFr(keyTarget(r).snoozeUntil)}` : '');
          return `<div class="item-row clickable focus-row ${d ? 'done' : ''}" onclick="keyOpen('${k}')">
            <div class="item-main"><span class="item-title">${d ? '✓ ' : ''}${esc(keyLabel(r))}</span><span class="item-sub">${esc(sub)}</span></div>
            ${pinBtn(k)}
          </div>`;
        }).join('')}</div>
      </div>`;
    }

    // ---------- Départs : date du dernier jour ----------
    function leavingInfo(name, id) {
      const list = state.checklists.filter(c => checklistKind(c) === 'offboarding' && (c.tasks || []).some(t => !isTaskDone(t)) && samePerson(c.personId || '', checklistPersonName(c), id, name));
      if (!list.length) return null;
      const dates = list.map(c => c.refDate).filter(Boolean).sort();
      return { date: dates[0] || null };
    }
    function leaveAlert(i, noDate, withDate) {
      const info = leavingInfo(i.collab, i.collabId);
      if (!info) return null;
      if (!info.date) return { level: 'med', text: noDate };
      const d = daysUntil(info.date);
      return { level: d <= 3 ? 'high' : 'med', text: withDate(d < 0 ? null : formatDateFr(info.date)) };
    }

    // ---------- Fiche personne ----------
    function openPerson(id) {
      const p = personById(id);
      if (!p) { toast('Enregistrer d’abord l’annuaire pour ouvrir la fiche de cette personne.'); return; }
      const label = { flotte: 'Matériel', acces: 'Accès', licences: 'Licence', vehicules: 'Véhicule' };
      const held = heldBy(p.name, p.id);
      const heldIds = new Set(held.map(i => i.id));
      const others = state.items.filter(i => i.collabId === p.id && TYPES[i.type] && moduleOn(i.type) && !heldIds.has(i.id));
      const cls = state.checklists.map((c, cIdx) => ({ c, cIdx })).filter(x => x.c.personId === p.id);
      const leave = leavingInfo(p.name, p.id);
      const row = i => `<button type="button" class="linked-item" onclick="closeModal('personModal'); openItemModal('${i.type}', ${Number(i.id)})"><span>${typeDef(i.type).icon || ''} ${esc(i.name)}${xv(i, 'serial') ? ' <small>· ' + esc(xv(i, 'serial')) + '</small>' : ''}${xv(i, 'ident') ? ' <small>· ' + esc(xv(i, 'ident')) + '</small>' : ''}</span><small>${esc(label[i.type] || typeDef(i.type).label || '')} · ${esc(i.status)}</small></button>`;
      const clRow = ({ c, cIdx }) => {
        const done = c.tasks.filter(isTaskDone).length;
        const pct = c.tasks.length ? Math.round(done / c.tasks.length * 100) : 0;
        return `<button type="button" class="linked-item" onclick="closeModal('personModal'); openChecklist(${cIdx})"><span>${esc(c.title)}</span><small>${c.refDate ? esc(refLabel(checklistKind(c))) + ' : ' + formatDateFr(c.refDate) + ' · ' : ''}${done}/${c.tasks.length} étapes (${pct} %)</small></button>`;
      };
      document.getElementById('personTitle').textContent = personLabel(p);
      document.getElementById('personBody').innerHTML = `
        ${leave ? `<div class="off-block"><b>Départ en cours${leave.date ? ' · dernier jour : ' + esc(longDay(leave.date)) : ''}</b>${held.length ? `<span>${plural(held.length, 'élément est encore à récupérer ou à couper', 'éléments sont encore à récupérer ou à couper')} avant le départ.</span>` : '<span>Plus rien d’attribué dans l’outil.</span>'}</div>` : ''}
        <div class="detail-label">Détient actuellement (${held.length})</div>
        <div class="linked-list" style="margin-bottom:16px;">${held.length ? held.map(row).join('') : '<p class="item-sub" style="margin:0;">Ni matériel, ni accès, ni licence, ni véhicule attribués dans l’outil.</p>'}</div>
        ${cls.length ? `<div class="detail-label">Checklists</div><div class="linked-list" style="margin-bottom:16px;">${cls.map(clRow).join('')}</div>` : ''}
        ${others.length ? `<div class="detail-label">Autres fiches (${others.length})</div><div class="linked-list" style="margin-bottom:16px;">${others.map(row).join('')}</div>` : ''}
        <p class="item-sub" style="margin:0;">Rien de sensible dans l'outil : pas de santé, de salaire, de coordonnées bancaires ni d'adresse personnelle.</p>`;
      document.getElementById('personModal').classList.add('open');
    }
    function personBtn(id, name) {
      if (!id || !personById(id)) return '';
      return `<button type="button" class="btn btn-secondary btn-sm" onclick="event.stopPropagation(); openPerson('${esc(id)}')">👤 Fiche de ${esc(name || personById(id).name)}</button>`;
    }

    // ---------- Checklists : réglages et étapes ----------
    let ownerFilter = '';
    function setOwnerFilter(v) { ownerFilter = v; renderChecklists(); }
    function setClField(cIdx, field, value) {
      if (isReadonly) return;
      const cl = state.checklists[cIdx];
      if (!cl) return;
      cl[field] = value;
      saveState();
    }
    function setTaskOwner(cIdx, tIdx, value) {
      if (isReadonly) return;
      const t = state.checklists[cIdx] && state.checklists[cIdx].tasks[tIdx];
      if (!t) return;
      t.owner = value;
      saveState();
    }
    function newChecklistTypeChanged() {
      const type = document.getElementById('newCollabType').value;
      const date = document.getElementById('newCollabDate');
      date.title = refLabel(type);
      document.getElementById('newCollabDateLabel').textContent = refLabel(type);
      document.getElementById('newCollabContract').style.display = ['onboarding', 'offboarding'].includes(type) ? '' : 'none';
    }

    // =====================================================================
    // v24 : démonstration avec une entreprise fictive (données séparées des vraies)
    // =====================================================================
    function buildDemoState(preset) {
      const T = toDateStr(new Date());
      const d = n => addDaysStr(T, n);
      const iso = n => new Date(Date.now() + n * 864e5).toISOString();
      const Y = new Date().getFullYear();
      const yStart = `${Y}-01-05`;
      const items = [];
      let k = 0;
      const add = (type, name, category, status, o = {}) => {
        const { age = 60, changed = 30, invAge = 6, ...rest } = o;
        const id = 900000000000 + (++k);
        items.push({
          id, type, name, category, status, collab: '', site: '', urgency: 'none', cost: null, costPeriod: 'Ponctuel', currency: 'EUR',
          expenseDate: '', invoiceStatus: '', invoiceNote: '', notes: '', offers: [], retained: -1, budgetLine: '', tasks: [], links: [], x: {},
          createdAt: iso(-age), updatedAt: iso(-Math.min(age, 2)), statusChangedAt: iso(-changed),
          invoiceUpdatedAt: rest.invoiceStatus ? iso(-invAge) : null, demo: true, ...rest
        });
        return id;
      };

      // ---------- Bâtiment ----------
      add('demandes', 'Clim en panne salle Jupiter', 'Chauffage / Clim', 'En attente prestataire', { site: 'Paris', location: 'Salle Jupiter, 2e étage', provider: 'ClimaTech — ticket #4521', urgency: 'high', collab: 'Sarah Benali', age: 9, changed: 6 });
      add('demandes', 'Imprimante bloquée au 1er étage', 'Imprimante', 'Nouvelle', { site: 'Lyon', location: '1er étage', collab: 'Hugo Lambert', age: 4, changed: 4 });
      add('demandes', 'Badge qui ne s’active plus', 'Badge & accès', 'En cours', { site: 'Paris', collab: 'Thomas Roux', age: 2, changed: 1 });
      add('demandes', 'Chaise cassée poste 14', 'Mobilier & équipement', 'Nouvelle', { site: 'Paris', collab: 'Léo Martin', age: 1, changed: 1 });
      add('demandes', 'Wifi instable dans l’open space', 'Wifi & réseau', 'Résolue', { site: 'Bordeaux', collab: 'Marc Delorme', age: 20, changed: 17 });
      add('demandes', 'Fuite lavabo sanitaires RDC', 'Plomberie / Électricité', 'Résolue', { site: 'Paris', provider: 'Plomberie Express', age: 35, changed: 33, cost: 180, expenseDate: d(-33), invoiceStatus: 'Reçue', invAge: 9 });

      add('locaux', 'Ménage bureaux Paris', 'Ménage & Propreté', 'Contrat actif', { site: 'Paris', cost: 1450, costPeriod: 'Mensuel', expenseDate: yStart, invoiceStatus: 'Payée', notes: 'Passage chaque soir · Net’Pro Services' });
      add('locaux', 'Ménage bureaux Lyon', 'Ménage & Propreté', 'Contrat actif', { site: 'Lyon', cost: 690, costPeriod: 'Mensuel', expenseDate: yStart, invoiceStatus: 'Transmise à la compta' });
      add('locaux', 'Maintenance climatisation', 'Maintenance', 'Intervention prévue', { site: 'Paris', cost: 2400, costPeriod: 'Annuel', expenseDate: `${Y}-03-01`, notes: 'Visite annuelle · ClimaTech' });
      add('locaux', 'Fontaines à eau', 'Vie de bureau', 'Contrat actif', { cost: 95, costPeriod: 'Mensuel', expenseDate: yStart });
      add('locaux', 'Corbeilles de fruits', 'Vie de bureau', 'À relancer', { site: 'Paris', cost: 120, costPeriod: 'Mensuel', expenseDate: yStart, invoiceStatus: 'Contrôlée – écart', invoiceNote: 'livraison du 14 non effectuée', invAge: 4 });

      const bailParis = add('bail', 'Bureaux Paris 11e', 'Bail commercial', 'À renégocier', { site: 'Paris', cost: 8500, costPeriod: 'Mensuel', expenseDate: yStart, noticeValue: 6, noticeUnit: 'mois', x: { landlord: 'SCI Voltaire', agency: 'Cabinet Martel', due: d(250), charges: 950, chargesReg: d(50) } });
      add('bail', 'Bureaux Lyon Part-Dieu', 'Bail professionnel', 'En cours', { site: 'Lyon', cost: 3200, costPeriod: 'Mensuel', expenseDate: yStart, noticeValue: 6, noticeUnit: 'mois', x: { landlord: 'Foncière du Rhône', due: d(700), charges: 310 } });
      add('bail', 'Coworking Bordeaux', 'Coworking', 'En cours', { site: 'Bordeaux', cost: 1100, costPeriod: 'Mensuel', expenseDate: yStart, noticeValue: 1, noticeUnit: 'mois', x: { landlord: 'Les Chartrons Coworking', due: d(40) } });

      add('acces', 'Badge entrée principale', 'Badge', 'Actif', { site: 'Paris', collab: 'Julien Moreau', x: { ident: 'B-1042', handedAt: d(-700) } });
      add('acces', 'Badge entrée principale', 'Badge', 'Actif', { site: 'Paris', collab: 'Sarah Benali', x: { ident: 'B-1077', handedAt: d(-400) } });
      add('acces', 'Clé du local vélos', 'Clé', 'Perdu', { site: 'Paris', collab: 'Thomas Roux', x: { ident: 'C-12' }, changed: 3 });
      add('acces', 'Badge parking', 'Accès parking', 'À restituer', { site: 'Lyon', collab: 'Marc Delorme', x: { ident: 'P-08' } });
      add('acces', 'Badge entrée Lyon', 'Badge', 'Actif', { site: 'Lyon', collab: 'Hugo Lambert', x: { ident: 'L-221', handedAt: d(-20) } });

      add('securite', 'Vérification des extincteurs', 'Incendie', 'À jour', { site: 'Paris', x: { lastDate: d(-340), period: 12, provider: 'Sécurifeu' } });
      add('securite', 'Vérification des installations électriques', 'Électricité', 'Planifié', { site: 'Paris', cost: 540, expenseDate: d(15), x: { lastDate: d(-350), period: 12, provider: 'Contrôle Élec Conseil' } });
      add('securite', 'Exercice d’évacuation', 'Évacuation', 'À planifier', { site: 'Lyon', x: { lastDate: d(-200), period: 6 } });
      add('securite', 'Mise à jour du DUERP', 'DUERP & prévention', 'À jour', { x: { lastDate: d(-90), period: 12 } });
      add('securite', 'Trousses de premiers secours', 'Premiers secours', 'Réserves à lever', { site: 'Bordeaux', x: { lastDate: d(-30), period: 6 } });
      add('securite', 'Éclairage de sécurité (BAES)', 'Électricité', 'À jour', { site: 'Paris', x: { lastDate: d(-120), period: 12 } });

      add('consommables', 'Capsules café', 'Café & boissons', 'En stock', { site: 'Paris', x: { qty: 4, min: 5, unit: 'boîtes de 50', supplier: 'Bureau Plus' } });
      add('consommables', 'Papier A4', 'Papeterie & impression', 'En stock', { site: 'Paris', x: { qty: 18, min: 6, unit: 'ramettes', supplier: 'Bureau Plus' } });
      add('consommables', 'Gel hydroalcoolique', 'Entretien & hygiène', 'Commandé', { site: 'Lyon', cost: 85, expenseDate: d(-3), invoiceStatus: 'Attendue', changed: 3, x: { qty: 1, min: 3, unit: 'flacons' } });
      add('consommables', 'Thé et infusions', 'Café & boissons', 'En stock', { site: 'Bordeaux', x: { qty: 9, min: 3, unit: 'boîtes' } });

      // ---------- Contrats & finances ----------
      add('admin', 'Assurance multirisque locaux', 'Assurance', 'Contrat actif', { cost: 4200, costPeriod: 'Annuel', expenseDate: `${Y}-02-01`, dueDate: d(110), renewalType: 'Tacite reconduction', noticeValue: 2, noticeUnit: 'mois', contact: 'Agence Horizon Assurances — contact@horizon.example' });
      add('admin', 'Contrat courrier et affranchissement', 'Contrat', 'Contrat actif', { site: 'Paris', cost: 180, costPeriod: 'Mensuel', expenseDate: yStart, dueDate: d(200), renewalType: 'Tacite reconduction', noticeValue: 1, noticeUnit: 'mois' });
      add('admin', 'Maintenance des photocopieurs', 'Contrat', 'À renouveler', { cost: 390, costPeriod: 'Trimestriel', expenseDate: yStart, dueDate: d(35), renewalType: 'Terme fixe' });
      add('admin', 'Contrat traiteur événements', 'Contrat', 'À signer / En cours', { cost: 6000, costPeriod: 'Annuel', expenseDate: d(-10), changed: 5 });
      add('admin', 'Procédure notes de frais', 'Procédure interne', 'Contrat actif', { notes: 'Validée par la direction financière' });
      add('admin', 'Renouvellement du contrat de télésurveillance', 'Contrat', 'Bloqué', { site: 'Paris', blockedBy: 'Décision COO / direction', blockedNote: 'deux offres à départager, écart de 1 800 €/an', cost: 2400, costPeriod: 'Annuel', expenseDate: d(30), dueDate: d(45), changed: 9 });
      add('locaux', 'Rénovation de la cuisine Lyon', 'Maintenance', 'Bloqué', { site: 'Lyon', blockedBy: 'Décision N+1', blockedNote: 'choix du devis et du calendrier', changed: 16 });

      const devisMenage = add('devis', 'Prestataire ménage 2027', 'Prestataire', 'Devis reçus', { changed: 8, x: { deadline: d(12) }, notes: 'Critères : prix, réactivité, produits écologiques',
        offers: [{ provider: 'Net’Pro Services', price: 1450, delay: '1 mois', note: 'prix actuel' }, { provider: 'Brillance Pro', price: 1290, delay: '3 semaines', note: 'produits écolabel' }, { provider: 'Ménage & Co', price: 1380, delay: '1 mois', note: '' }] });
      add('devis', 'Mobilier salle de réunion Lyon', 'Achat matériel', 'Décision prise', { x: {}, retained: 0,
        offers: [{ provider: 'Bureau Plus', price: 3400, delay: '6 semaines', note: 'livraison et montage inclus' }, { provider: 'Mobilier Design Pro', price: 4100, delay: '4 semaines', note: '' }] });

      add('sinistres', 'Dégât des eaux plafond salle Mars', 'Dégât des eaux', 'Expertise', { site: 'Paris', changed: 18, x: { eventDate: d(-25), declared: d(-23), insurer: 'Horizon Assurances', claimNo: 'SIN-58213', estimate: 3200 } });
      add('sinistres', 'Vol d’un ordinateur portable', 'Vol / effraction', 'À déclarer', { site: 'Lyon', x: { eventDate: d(-1) } });

      add('fournisseurs', 'Net’Pro Services', 'Ménage & entretien', 'Actif', { x: { contactName: 'Karim B.', email: 'contact@netpro.example', phone: '01 23 45 67 89', rating: '★★★ Correct', review: d(60) } });
      add('fournisseurs', 'ClimaTech', 'Maintenance & travaux', 'À évaluer', { x: { contactName: 'Service client', email: 'sav@climatech.example', rating: '★★ Moyen', review: d(14) } });
      add('fournisseurs', 'Bureau Plus', 'Fournitures & consommables', 'Actif', { x: { contactName: 'Nadia L.', rating: '★★★★ Bon', review: d(150) } });
      add('fournisseurs', 'LeasePro', 'IT & télécom', 'Actif', { x: { contactName: 'Équipe grands comptes', rating: '★★★★ Bon' } });
      add('fournisseurs', 'Brillance Pro', 'Ménage & entretien', 'En test', { x: { rating: '', review: d(45) } });

      add('notes_frais', 'Taxi gare de Lyon — rendez-vous client', 'Transport', 'Validée', { collab: 'Sarah Benali', cost: 38.5, expenseDate: d(-20), changed: 16, x: { receipt: 'Reçu' } });
      add('notes_frais', 'Déjeuner équipe projet', 'Repas', 'À justifier', { collab: 'Thomas Roux', cost: 96, expenseDate: d(-6), x: { receipt: 'Manquant' } });
      add('notes_frais', 'Hôtel Lyon — atelier', 'Hébergement', 'Remboursée', { collab: 'Marc Delorme', cost: 142, expenseDate: d(-15), x: { receipt: 'Reçu', trip: 'Atelier équipe Lyon', paidOn: d(-5) } });

      // ---------- IT ----------
      add('flotte', 'MacBook Pro 14" M3', 'Ordinateur', 'Attribué', { site: 'Paris', collab: 'Julien Moreau', cost: 2290, expenseDate: d(-500), x: { mode: 'Achat', serial: 'C02FK3MD', condition: 'Bon', purchaseDate: d(-500), warrantyEnd: d(230), lifeMonths: 48 } });
      add('flotte', 'iPhone 14', 'Téléphone', 'Attribué', { site: 'Paris', collab: 'Julien Moreau', cost: 790, expenseDate: d(-600), x: { mode: 'Achat', serial: 'F2LX9QK', condition: 'Bon', purchaseDate: d(-600), lifeMonths: 36 } });
      add('flotte', 'MacBook Air 13" M2', 'Ordinateur', 'Attribué', { site: 'Paris', collab: 'Sarah Benali', cost: 1490, expenseDate: d(-1420), x: { mode: 'Achat', serial: 'C02DQ8', condition: 'Usé', purchaseDate: d(-1420), lifeMonths: 48, replaceCost: 1590 } });
      add('flotte', 'Dell Latitude 7440', 'Ordinateur', 'Attribué', { site: 'Lyon', collab: 'Hugo Lambert', cost: 59, costPeriod: 'Mensuel', expenseDate: yStart, x: { mode: 'Location', serial: 'DL7440-221', purchaseDate: `${Y - 1}-03-01`, lessor: 'LeasePro', contractNo: 'LP-2231', leaseEnd: d(150), endOption: 'Restituer' } });
      add('flotte', 'MacBook Air 13" M3', 'Ordinateur', 'Commandé', { site: 'Paris', collab: 'Inès Garnier', cost: 1590, expenseDate: d(-4), invoiceStatus: 'Attendue', invAge: 4, changed: 4, x: { mode: 'Achat', purchaseDate: d(-4), lifeMonths: 48 } });
      add('flotte', 'MacBook Pro 13" (2019)', 'Ordinateur', 'En réparation', { site: 'Paris', collab: 'Thomas Roux', cost: 1890, expenseDate: d(-1900), x: { mode: 'Achat', serial: 'C02Z1YX', condition: 'À réparer', purchaseDate: d(-1900), lifeMonths: 72, replaceCost: 1690 } });
      add('flotte', 'Écran Dell 27"', 'Écran', 'En stock', { site: 'Bordeaux', cost: 280, expenseDate: d(-200), invoiceStatus: 'Payée', x: { mode: 'Achat', purchaseDate: d(-200), condition: 'Neuf', lifeMonths: 72 } });

      add('licences', 'Google Workspace', 'Productivité', 'Actif / Attribué', { cost: 1080, costPeriod: 'Mensuel', expenseDate: yStart, licDueDate: d(140), licRenewalType: 'Tacite reconduction', noticeValue: 1, noticeUnit: 'mois', x: { seatsBought: 80, seatsUsed: 74 } });
      add('licences', 'Slack Pro', 'Productivité', 'Actif / Attribué', { cost: 610, costPeriod: 'Mensuel', expenseDate: yStart, x: { seatsBought: 80, seatsUsed: 71 } });
      add('licences', 'Figma', 'Design', 'Actif / Attribué', { collab: 'Julien Moreau', cost: 45, costPeriod: 'Mensuel', expenseDate: yStart, x: { seatsBought: 1, seatsUsed: 1 } });
      add('licences', 'Suite de création graphique', 'Design', 'À renouveler', { cost: 2700, costPeriod: 'Annuel', expenseDate: `${Y}-01-20`, licDueDate: d(75), licRenewalType: 'Tacite reconduction', noticeValue: 1, noticeUnit: 'mois', x: { seatsBought: 5, seatsUsed: 3 } });
      add('licences', 'Gestionnaire de mots de passe', 'Sécurité', 'Actif / Attribué', { cost: 230, costPeriod: 'Mensuel', expenseDate: yStart, x: { seatsBought: 80, seatsUsed: 80 } });

      // ---------- Équipe ----------
      add('events', 'Afterwork de fin d’année', 'Afterwork', 'Confirmé / Planifié', { site: 'Paris', eventDate: d(6), eventLocation: 'Rooftop des bureaux', eventParticipants: 60, eventInviteStatus: 'Envoyée', eventBudget: 2000, cost: 1800, invoiceStatus: 'Attendue',
        tasks: [{ text: 'Réserver le lieu / la salle', done: true }, { text: 'Envoyer l’invitation agenda', done: true }, { text: 'Commander le traiteur / matériel', done: true }, { text: 'Faire une relance J-2', done: false }, { text: 'Débriefer et partager les photos', done: false }] });
      add('events', 'Séminaire annuel', 'Séminaire', 'Devis / Validation', { eventDate: d(70), eventLocation: 'Domaine des Tilleuls', eventParticipants: 85, eventInviteStatus: 'Invitation non envoyée', eventBudget: 12000, changed: 12 });
      add('events', 'Newsletter interne de janvier', 'Communication interne', 'En préparation', { eventDate: d(24), eventLocation: 'Slack #general' });
      add('events', 'Petit-déjeuner de rentrée', 'Team Building', 'Réalisé / Publié', { eventDate: d(-100), eventParticipants: 70, cost: 650, invoiceStatus: 'Payée' });

      add('deplacements', 'Atelier équipe Lyon', 'Train', 'Terminé', { collab: 'Marc Delorme', cost: 210, expenseDate: d(-15), invoiceStatus: 'Payée', x: { destination: 'Lyon', date: d(-15), returnDate: d(-14), booking: 'Plateforme de voyage' } });
      add('deplacements', 'Salon de l’innovation — Paris', 'Mixte', 'À organiser', { collab: 'Sarah Benali', x: { destination: 'Paris Expo', date: d(10), returnDate: d(11) } });
      add('deplacements', 'Visite du site de Bordeaux', 'Train', 'Réservé', { collab: 'Thomas Roux', cost: 160, expenseDate: d(21), x: { destination: 'Bordeaux', date: d(21), returnDate: d(22), booking: 'Agence de voyage' } });

      add('qvt', 'Tri des biodéchets à la cafétéria', 'Environnement & déchets', 'En cours', { site: 'Paris', cost: 300, expenseDate: d(-40), x: { date: d(40), kpi: '−30 % de déchets non triés' } });
      add('qvt', 'Atelier posture et ergonomie', 'Bien-être & santé', 'Planifiée', { cost: 450, expenseDate: d(18), x: { date: d(18), kpi: '20 participants' } });
      add('qvt', 'Forfait mobilités durables', 'Mobilité', 'Idée', { snoozeCount: 3 });
      add('qvt', 'Collecte solidaire de fin d’année', 'Engagement & solidarité', 'Réalisée', { x: { result: '42 colis remis à une association' } });

      add('procedures', 'Commander des fournitures', 'Achats & factures', 'Publiée', { x: { lastDate: d(-200), period: 12 } });
      add('procedures', 'Accueillir un visiteur', 'Accès & sécurité', 'À revoir', { x: { lastDate: d(-380), period: 12 }, snoozeUntil: d(5), snoozeCount: 1 });
    add('procedures', 'Passation OM : qui gère quoi pendant mes absences', 'Continuité', 'Publiée', { collab: 'Office Manager', notes: 'À relire avant chaque congé ou semaine d’école.', x: { lastDate: d(-20), period: 6 }, tasks: ['Binôme désigné et prévenu', 'Validations urgentes : à qui les adresser', 'Accès critiques transmis via le gestionnaire de mots de passe', 'Prestataires à contacter en cas de panne', 'Rituels de la semaine à maintenir'].map(t => ({ text: t, done: false })) });
    add('procedures', 'Réflexe : coupure réseau ou fibre', 'Urgence & continuité', 'Publiée', { x: { lastDate: d(-60), period: 12, contact: 'Support opérateur : numéro à renseigner' }, tasks: ['Vérifier l’alimentation et les voyants de la box', 'Redémarrer la box, attendre 5 minutes', 'Appeler le support opérateur avec le numéro de ligne', 'Prévenir les équipes et basculer sur le partage de connexion', 'Noter l’incident dans le carnet'].map(t => ({ text: t, done: false })) });
    add('procedures', 'Réflexe : dégât des eaux', 'Urgence & continuité', 'Publiée', { x: { lastDate: d(-90), period: 12, contact: 'Syndic / gestionnaire : numéro à renseigner' }, tasks: ['Couper l’arrivée d’eau et l’électricité de la zone', 'Mettre les équipements à l’abri', 'Prévenir le gestionnaire du bâtiment', 'Photographier les dégâts, puis déclarer le sinistre', 'Informer la direction'].map(t => ({ text: t, done: false })) });
    add('procedures', 'Réflexe : panne électrique', 'Urgence & continuité', 'À revoir', { x: { lastDate: d(-400), period: 12, contact: 'Gestionnaire du bâtiment : numéro à renseigner' }, tasks: ['Vérifier le tableau électrique', 'Appeler le gestionnaire si la panne dépasse 15 minutes', 'Prévenir les équipes et proposer le télétravail', 'Sauvegarder et éteindre les équipements sensibles'].map(t => ({ text: t, done: false })) });
    add('procedures', 'Réflexe : alarme ou effraction', 'Urgence & continuité', 'Publiée', { x: { lastDate: d(-45), period: 12, contact: 'Société de télésurveillance : numéro à renseigner' }, tasks: ['Ne pas entrer seul si une intrusion est suspectée', 'Appeler les secours puis la télésurveillance', 'Ne rien toucher avant l’arrivée des forces de l’ordre', 'Informer la direction et l’assurance'].map(t => ({ text: t, done: false })) });
    add('procedures', 'Réflexe : évacuation incendie', 'Urgence & continuité', 'Publiée', { x: { lastDate: d(-30), period: 12, contact: 'Pompiers : 18 ou 112 · responsable d’étage : à renseigner' }, tasks: ['Déclencher l’alarme et appeler le 18 ou le 112', 'Faire évacuer par les issues de secours, sans ascenseur', 'Rejoindre le point de rassemblement et faire l’appel', 'Ne rentrer qu’avec l’accord des pompiers'].map(t => ({ text: t, done: false })) });
    add('procedures', 'Réflexe : badge ou clés perdus', 'Urgence & continuité', 'Publiée', { x: { lastDate: d(-75), period: 12, contact: 'Gestionnaire du bâtiment : numéro à renseigner' }, tasks: ['Désactiver le badge dans le système d’accès', 'Prévenir le gestionnaire si des clés sont perdues', 'Remettre un badge ou des clés de remplacement', 'Mettre à jour la fiche dans la rubrique Accès'].map(t => ({ text: t, done: false })) });
    add('demandes', 'Ampoule grillée salle Mars', 'Autre', 'Résolue', { age: 6, changed: 3 });
    add('demandes', 'Badge visiteur non restitué', 'Autre', 'Résolue', { age: 16, changed: 11 });
    add('demandes', 'Écran de la salle Jupiter qui scintille', 'Autre', 'Résolue', { age: 27, changed: 19 });
    add('demandes', 'Poubelles de tri à remplacer', 'Autre', 'Résolue', { age: 35, changed: 26 });
    add('demandes', 'Siège cassé en salle de pause', 'Autre', 'Résolue', { age: 44, changed: 36 });
    add('demandes', 'Badge d’une prestataire à renouveler', 'Autre', 'Nouvelle', { age: 2 });
    add('demandes', 'Réfection de la peinture du couloir', 'Autre', 'En cours', { age: 40, updatedAt: iso(-21) });
    add('demandes', 'Étagères du local archives à fixer', 'Autre', 'En cours', { age: 33, updatedAt: iso(-18) });
    add('licences', 'Abonnement visioconférence : renouvellement', 'Autre', 'Bloqué', { blockedBy: 'Décision N+1', blockedNote: 'Budget à valider avant le renouvellement', licDueDate: d(21), cost: 420, costPeriod: 'Annuel' });
    add('flotte', 'Casques audio équipe support', 'Autre', 'Bloqué', { blockedBy: 'Prestataire / outil externe', blockedNote: 'Date de livraison non confirmée', cost: 960, costPeriod: 'Ponctuel', expenseDate: d(-12), invoiceStatus: 'Attendue' });
    add('admin', 'Contrat de maintenance ascenseur : avenant', 'Autre', 'Bloqué', { blockedBy: 'Validation DPO / Juridique', blockedNote: 'Relecture de la clause de résiliation', dueDate: d(70), cost: 310, costPeriod: 'Mensuel' });
      add('procedures', 'Déclarer un incident informatique', 'Matériel & IT', 'Publiée', { x: { lastDate: d(-60), period: 12 } });

      // ---------- Stockage & parc auto ----------
      add('stock_espaces', 'Box Ivry n°214', 'Box / self-stockage', 'Actif', { cost: 240, costPeriod: 'Mensuel', expenseDate: yStart, noticeValue: 1, noticeUnit: 'mois', x: { address: 'Ivry-sur-Seine', surface: 12, occupancy: 85, access: 'Badge chez l’OM', due: d(200) } });
      add('stock_espaces', 'Réserve sous-sol Lyon', 'Réserve / cave', 'Actif', { site: 'Lyon', x: { address: 'Bureaux Part-Dieu, niveau -1', surface: 20, occupancy: 40 } });
      add('stock_inventaire', 'Kakemonos salon', 'PLV & goodies', 'En stock', { x: { space: 'Box Ivry n°214', spot: 'Étagère 2', qty: 6, team: 'Marketing' } });
      add('stock_inventaire', 'Chaises pliantes', 'Mobilier', 'En stock', { x: { space: 'Box Ivry n°214', spot: 'Fond du box', qty: 40, team: 'Événements' } });
      add('stock_inventaire', 'Archives comptables', 'Archives', 'En stock', { x: { space: 'Réserve sous-sol Lyon', spot: 'Allée B', qty: 18, ref: 'ARCH-2019-2021', team: 'Finance' } });
      add('stock_inventaire', 'Écrans 24" à reconditionner', 'Matériel IT', 'À trier', { x: { space: 'Box Ivry n°214', qty: 7, team: 'IT' } });
      add('stock_mouvements', 'Retour du stand après le salon', 'Entrée', 'Planifié', { cost: 450, expenseDate: d(4), x: { date: d(4), to: 'Box Ivry n°214', what: 'Kakemonos, 2 comptoirs', carrier: 'Transports Leroy' } });
      add('stock_mouvements', 'Transfert des archives vers Lyon', 'Transfert entre sites', 'Fait', { cost: 380, expenseDate: d(-50), x: { date: d(-50), to: 'Réserve sous-sol Lyon', what: '18 cartons', carrier: 'Transports Leroy' } });

      add('vehicules', 'Peugeot e-208 — service', 'Voiture de service', 'En service', { site: 'Paris', collab: 'Marc Delorme', cost: 420, costPeriod: 'Mensuel', expenseDate: yStart, noticeValue: 3, noticeUnit: 'mois', x: { plate: 'GH-512-KL', ct: d(40), service: d(12), due: d(300), insurance: 'Flotte auto Horizon' } });
      add('vehicules', 'Renault Kangoo — utilitaire', 'Utilitaire', 'Immobilisé', { site: 'Lyon', cost: 380, costPeriod: 'Mensuel', expenseDate: yStart, x: { plate: 'FB-221-ZT', service: d(9), ct: d(160) } });
      add('pv', 'Avis de stationnement n°2026-118', 'Stationnement', 'À traiter', { site: 'Paris', x: { notice: d(-30), vehicle: 'Peugeot e-208 — service', amount: 35 } });

      // ---------- Checklists ----------
      const checklists = [];
      const mkCl = (kind, name, refDate, extra = {}, keepLate = 1, doneFirst = 0) => {
        const contract = extra.contract || '';
        const tasks = (RH_TEMPLATES[kind] || [])
          .filter(it => !(contract && it && typeof it === 'object' && Array.isArray(it.skip) && it.skip.includes(contract)))
          .map(it => typeof it === 'string' ? { id: newTaskId(), text: it, done: false, recurrence: 'once' }
            : { id: newTaskId(), text: it.text, detail: it.detail || '', owner: it.owner || '', ...(it.anchor ? { anchor: it.anchor } : {}), done: false, recurrence: 'once' });
        const cl = { id: `${kind}_${900000 + checklists.length}`, kind, title: `${CL_KINDS[kind]} — ${name}`, refDate, ...extra, tasks };
        const mark = (t, ago) => { t.done = true; t.doneAt = iso(-ago); t.donePeriod = 'once'; };
        const past = tasks.filter(t => { const due = taskDue(cl, t); return due && due < T; });
        past.forEach((t, i) => { if (i < past.length - keepLate) mark(t, Math.max(1, daysSinceStr(taskDue(cl, t)))); });
        tasks.slice(0, doneFirst).forEach((t, i) => mark(t, 3 + i));
        checklists.push(cl);
        return cl;
      };
      const off = mkCl('offboarding', 'Julien Moreau', d(6), { contract: 'CDI', personId: 'p_demo_julien' }, 2);
      mkCl('onboarding', 'Inès Garnier', d(9), { contract: 'CDI', peDate: addMonthsStr(d(9), 4), personId: 'p_demo_ines', kit: { poste: 'Chargée de communication', equipe: 'Marketing', manager: 'Sophie Bernard', binome: 'Lucas Petit', accueil: 'Camille Roux (Office Manager)', heure: '9h30', teletravail: 'mercredi et vendredi', materiel: 'MacBook et double écran' } }, 0);
      mkCl('onboarding', 'Hugo Lambert', d(-20), { contract: 'Stage', personId: 'p_demo_hugo', kit: { poste: 'Stagiaire développement', equipe: 'Produit', manager: 'Karim Haddad' } }, 0);
      mkCl('demenagement', 'Bureaux de Lyon', d(75), {}, 0);
      mkCl('rgpd', 'Revue annuelle', '', {}, 0, 7);
      mkCl('fournisseur', 'Contrat de nettoyage', d(60), {}, 0);
      mkCl('affichages', 'Siège de Paris', '', {}, 0);
    mkCl('absence', 'Semaine d’école', d(8), {}, 0);
    mkCl('absence', 'Congés de fin d’année', d(14), {}, 0);
      const restitution = off.tasks.find(t => /Récupérer ordinateur/i.test(t.text));

      const modules = {};
      NAV.filter(n => !n.core).forEach(n => { modules[n.key] = preset === 'complet' ? true : ESSENTIAL.includes(n.key); });
      const amounts = { b_admin: 12000, b_events: 12000, b_it: 32000, b_locaux: 200000, b_stockage: 4000, b_auto: 9000, b_mission: 3000, b_qvt: 3000 };
      const codes = { b_admin: '6160', b_events: '6257', b_it: '6156', b_locaux: '6132', b_stockage: '6135', b_auto: '6122', b_mission: '6251', b_qvt: '6475' };
      const budgets = JSON.parse(JSON.stringify(defaultData.config.budgets)).map(b => ({ ...b, amount: amounts[b.id] || 0, code: codes[b.id] || '', rhythm: 'month' }));
      const ymNow = ymOf(new Date());
      const budgetDismiss = [];
      budgets.forEach(b => [ymShift(ymNow, -1), ymNow].forEach(m => { if (!(b.id === 'b_auto' && m === ymNow)) budgetDismiss.push({ line: b.id, month: m }); }));
      const PL = [{ d: -2, ch: 'mail', log: [{ d: -5, ch: 'mail' }, { d: -9, ch: 'téléphone' }] }, { d: 0, ch: 'téléphone', log: [{ d: -3, ch: 'téléphone' }] }, { d: 2, ch: 'portail', log: [] }, { d: 4, ch: 'en personne', log: [{ d: -4, ch: 'mail' }] }, { d: 6, ch: 'mail', log: [{ d: -1, ch: 'portail' }] }, { d: 25, ch: 'mail', log: [] }];
    items.filter(i => i.status === 'Bloqué').forEach((i, k) => { const p = PL[k % PL.length]; i.relance = d(p.d); i.relanceChannel = p.ch; i.relanceLog = p.log.map(r => ({ d: d(r.d), ch: r.ch })); });
    items.filter(i => ['admin', 'devis', 'sinistres', 'bail'].includes(i.type)).forEach((i, k) => { i.archived = k % 3 !== 0; });
    items.filter(i => i.type === 'flotte' && i.invoiceStatus).forEach(i => { i.archived = ['Payée', 'Transmise à la compta'].includes(i.invoiceStatus); });
    items.filter(i => i.archived).forEach(i => { i.links = (i.links || []).concat([{ label: '2026_' + i.name.replace(/[^A-Za-zÀ-ÿ0-9]+/g, '_').slice(0, 40) + '.pdf', url: 'https://drive.example.com/archives/' + i.id }]); });
      return {
        config: {
          ...JSON.parse(JSON.stringify(defaultData.config)),
          sites: ['Paris', 'Lyon', 'Bordeaux'], currency: 'EUR', fiscalStartMonth: 1, modules, budgets, budgetDismiss,
        house: { entreprise: 'Atelier Nova', adresse: '12 rue des Lilas, 2e étage, Paris 11e : badge remis à l’accueil', signature: 'Camille, Office Manager' },
        people: [{ id: 'p_demo_ines', name: 'Inès Garnier', note: 'Arrive dans 9 jours (démo)' }, { id: 'p_demo_hugo', name: 'Hugo Lambert', note: 'Stagiaire arrivé il y a 20 jours (démo)' }, { id: 'p_demo_julien', name: 'Julien Moreau', note: 'Départ dans 6 jours (démo)' }],
          focus: { week: mondayStr(), keys: [restitution ? 't:' + restitution.id : null, 'i:' + devisMenage, 'i:' + bailParis].filter(Boolean) }
        },
        items, checklists, logs: [],
  tasks: [
   { id: 'dt1', title: 'Passer la commande mensuelle de fournitures', due: d(-1), owner: 'OM', rec: 'm' },
   { id: 'dt2', title: 'Point hebdo avec la DRH', due: d(0), owner: 'RH', rec: 'w' },
   { id: 'dt3', title: 'Relancer le plombier pour la pièce de l’évier', due: d(1), owner: 'OM', rec: '' },
   { id: 'dt4', title: 'Réserver la salle et le traiteur du séminaire', due: d(4), owner: 'OM', rec: '' },
   { id: 'dt5', title: 'Contrôler les accès visiteurs et les badges', due: d(5), owner: 'OM', rec: 'w' },
   { id: 'dt6', title: 'Préparer le budget prévisionnel de l’année prochaine', due: d(10), owner: 'Direction', rec: 'y' },
   { id: 'dt7', title: 'Comparer trois devis de contrat de nettoyage', due: '', owner: 'OM', rec: '' },
   { id: 'dt8', title: 'Rapprocher les factures reçues et celles transmises à la compta', due: d(-3), owner: 'OM', rec: 'm' },
   { id: 'dt9', title: 'Vérifier les extincteurs (contrôle trimestriel)', due: d(6), owner: 'OM', rec: 'q' },
   { id: 'dt10', title: 'Relire la fiche Passation OM avant mon départ', due: d(7), owner: 'OM', rec: '' },
   { id: 'dt11', title: 'Faire le tour des salles de réunion (câbles, visioconférence)', due: d(2), owner: 'IT', rec: 'w' },
   { id: 'dt12', title: 'Commander les cadeaux de fin d’année', due: d(-6), owner: 'OM', rec: '' },
   { id: 'dt13', title: 'Envoyer le compte rendu du point avec la DRH', due: d(0), owner: 'OM', rec: '' },
   { id: 'dt14', title: 'Renouveler les affichages obligatoires', due: d(30), owner: 'OM', rec: 'y' }
  ],
        meta: { setupDone: true, stepsHidden: true, demo: true, demoPreset: preset, lastExportAt: new Date().toISOString(), changes: 0 }
      };
    }
    function daysSinceStr(dateStr) { return dateStr ? -daysUntil(dateStr) : 0; }

    async function startDemo(preset) {
      if (IS_READER) return;
      if (!IS_DEMO && !(await askConfirm('Ouvrir la démonstration avec une entreprise fictive ? Les vraies données ne sont ni modifiées ni affichées : elles reviennent en quittant la démonstration.', { title: 'Démonstration', okLabel: 'Ouvrir la démonstration', danger: false }))) return;
      try {
        localStorage.setItem(DEMO_KEY, JSON.stringify(buildDemoState(preset)));
        localStorage.setItem(DEMO_FLAG, '1');
      } catch (e) { toast('Ce navigateur bloque l’enregistrement : démonstration impossible ici.'); return; }
      location.reload();
    }
    function stopDemo() {
      try { localStorage.removeItem(DEMO_FLAG); localStorage.removeItem(DEMO_KEY); } catch (e) {}
      location.reload();
    }
    function renderDemoBanner() {
      const el = document.getElementById('demoBanner');
      if (!el) return;
      const fictive = IS_DEMO || (IS_READER && state.meta && state.meta.demo);
      el.style.display = fictive ? '' : 'none';
      if (!fictive) return;
      if (IS_READER) { el.innerHTML = '<span>🎭 Données fictives : entreprise de démonstration.</span>'; return; }
      const preset = (state.meta && state.meta.demoPreset) || 'complet';
      el.innerHTML = `<span>🎭 <b>Démonstration</b> · entreprise fictive. Les vraies données sont intactes et reviennent en quittant la démonstration.</span>
        <span class="demo-actions">
          <span class="seg-sm"><button type="button" class="${preset === 'essentiel' ? 'active' : ''}" onclick="startDemo('essentiel')">Essentiel</button><button type="button" class="${preset === 'complet' ? 'active' : ''}" onclick="startDemo('complet')">Complet</button></span>
          <button type="button" class="btn btn-primary btn-sm" onclick="stopDemo()">Quitter la démonstration</button>
        </span>`;
    }
    function renderDemoSettings() {
      const box = document.getElementById('demoSettingsBox');
      const sub = document.getElementById('demoSettingsSub');
      if (!box || !sub) return;
      if (IS_DEMO) {
        sub.textContent = 'Démonstration en cours, avec une entreprise fictive. Les vraies données reviennent en la quittant.';
        box.innerHTML = `<button type="button" class="btn btn-secondary" onclick="startDemo('${(state.meta && state.meta.demoPreset) || 'complet'}')">Remettre à zéro</button><button type="button" class="btn btn-primary" onclick="stopDemo()">Quitter</button>`;
      } else {
        sub.textContent = 'Une entreprise fictive sur 3 sites, toutes les rubriques remplies : idéal pour présenter l’outil. Les vraies données ne sont ni modifiées ni montrées.';
        box.innerHTML = `<button type="button" class="btn btn-secondary" onclick="startDemo('essentiel')">Démo Essentiel</button><button type="button" class="btn btn-primary" onclick="startDemo('complet')">Démo Complet</button>`;
      }
    }

    // =====================================================================
    // v25 : décisions et attentes (lues dans les statuts existants, sans saisie en plus)
    // =====================================================================
    // Statuts qui attendent une décision ou une signature côté entreprise
    const ARBITRATE_STATUS = { devis: ['Devis reçus'], admin: ['À signer / En cours'], events: ['Devis / Validation'], locaux: ['Devis'], fournisseurs: ['À remplacer'] };
    // Statuts qui attendent un tiers (prestataire, assureur, administration)
    const THIRD_STATUS = { demandes: ['En attente prestataire'], sinistres: ['Déclaré', 'Expertise', 'Indemnisation en cours'], pv: ['Contesté'] };
    // Motifs de blocage : qui doit trancher
    const DECIDER_OF = { 'Décision N+1': 'N+1', 'Décision COO / direction': 'COO / direction', 'Budget': 'Budget', 'Décision en attente': '' };
    function waitingSince(i) {
      const ref = i.statusChangedAt || i.updatedAt || i.createdAt;
      if (!ref) return null;
      return Math.max(0, Math.floor((Date.now() - new Date(ref).getTime()) / 864e5));
    }
    function waitInfo(i) {
      if (isItemClosed(i)) return null;
      if (i.status === 'Bloqué') {
        if (i.blockedBy in DECIDER_OF || !i.blockedBy) return { kind: 'decide', who: DECIDER_OF[i.blockedBy] || '', what: 'Bloqué' };
        return { kind: 'third', who: i.blockedBy === 'Autre' ? '' : i.blockedBy, what: 'Bloqué' };
      }
      if ((ARBITRATE_STATUS[i.type] || []).includes(i.status)) return { kind: 'decide', who: '', what: i.status };
      if ((THIRD_STATUS[i.type] || []).includes(i.status)) return { kind: 'third', who: i.type === 'demandes' ? (i.provider || 'Prestataire') : i.type === 'sinistres' ? (xv(i, 'insurer') || 'Assureur') : '', what: i.status };
      return null;
    }
    function waitingItems() {
      const out = { decide: [], third: [] };
      visibleItems().forEach(i => {
        if (isSnoozed(i)) return;
        const w = waitInfo(i);
        if (w) out[w.kind].push({ item: i, ...w, days: waitingSince(i) });
      });
      const byAge = (a, b) => (b.days || 0) - (a.days || 0);
      out.decide.sort(byAge); out.third.sort(byAge);
      return out;
    }
    function waitAgeText(d) { return d == null ? '' : d === 0 ? "depuis aujourd'hui" : `depuis ${plural(d, 'jour', 'jours')}`; }
    function waitLevel(d) { return d >= 30 ? 'high' : d >= 14 ? 'med' : 'neutral'; }
    function renderWaiting() {
      const box = document.getElementById('waitCard');
      if (!box) return;
      const w = waitingItems();
      if (!w.decide.length && !w.third.length) { box.innerHTML = ''; return; }
      const pole = t => (POLES.find(p => p.type === t) || {}).label || '';
      const row = x => `<div class="item-row clickable" onclick="openItemModal('${x.item.type}', ${Number(x.item.id)})" title="Ouvrir la fiche">
          <div class="item-main">
            <span class="item-title">${esc(x.item.name)}</span>
            <span class="item-sub">${esc(pole(x.item.type))} · ${esc(x.what)}${x.item.blockedNote ? ' · ' + esc(x.item.blockedNote) : ''}</span>
          </div>
          <div class="urg-actions">${x.who ? `<span class="badge badge-neutral">${esc(x.who)}</span>` : ''}<span class="badge badge-${waitLevel(x.days)}">${esc(waitAgeText(x.days))}</span></div>
        </div>`;
      const col = (title, hint, list) => `<div class="wait-col">
          <div class="urg-head">${title} <span class="badge badge-neutral">${list.length}</span><span class="item-sub" style="font-weight:500;">${hint}</span></div>
          <div class="urg-group">${list.length ? list.slice(0, 6).map(row).join('') + (list.length > 6 ? `<div class="item-sub">… et ${list.length - 6} autre${list.length - 6 > 1 ? 's' : ''}</div>` : '') : '<div class="item-sub">Rien en attente. 👌</div>'}</div>
        </div>`;
      // Résumé par décideur : « 2 pour la COO / direction · 1 pour la N+1 »
      const who = {};
      w.decide.forEach(x => { const k = x.who || 'à préciser'; who[k] = (who[k] || 0) + 1; });
      const order = ['COO / direction', 'N+1', 'Budget', 'à préciser'];
      const whoTxt = Object.entries(who).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([k, n]) => `${n} ${k === 'à préciser' ? 'sans décideur précisé' : k === 'Budget' ? 'en arbitrage budget' : 'pour la ' + k}`).join(', ');
      box.innerHTML = `<div class="card" style="margin-bottom:18px;">
        <div class="section-head" style="margin-bottom:12px;">
          <div><h2>Décisions et attentes</h2>
          <p>${w.decide.length ? plural(w.decide.length, 'décision attendue', 'décisions attendues') + (whoTxt ? ' : ' + esc(whoTxt) : '') + '.' : 'Aucune décision attendue.'}${w.third.length ? ' ' + plural(w.third.length, 'sujet en attente', 'sujets en attente') + ' d’un tiers.' : ''}</p></div>
          ${isReadonly ? '' : '<button type="button" class="btn btn-secondary btn-sm" onclick="openRecap()">Récap de la semaine</button>'}
        </div>
        <div class="wait-grid">
          ${col('🧭 À arbitrer', 'devis, signatures, validations', w.decide)}
          ${col('⏳ En attente d’un tiers', 'prestataires, assureurs, juridique', w.third)}
        </div>
        ${isReadonly ? '' : '<p class="item-sub" style="margin-top:12px;">Repéré d’après les statuts, sans rien saisir en plus. Pour indiquer qui doit trancher : passer la fiche en « Bloqué » et choisir le motif « Décision N+1 » ou « Décision COO / direction ».</p>'}
      </div>`;
    }
    // Préréglage de la version en lecture seule : l'essentiel pour un point avec la direction
    const DIRECTION_SECTIONS = ['admin', 'bail', 'devis', 'securite', 'sinistres', 'licences', 'flotte', 'events', 'locaux', 'demandes', 'fournisseurs'];
    function sharePreset(kind) {
      document.querySelectorAll('.share-section').forEach(c => { c.checked = kind === 'all' ? true : DIRECTION_SECTIONS.includes(c.value); });
      document.getElementById('shareChecklists').checked = kind === 'all';
      document.getElementById('shareCosts').checked = true;
      document.getElementById('shareNotes').checked = false;
      toast(kind === 'all' ? 'Toutes les rubriques sont cochées' : 'Préréglage « Point direction » : contrats, devis, sécurité, IT, prestataires et budgets, sans notes ni checklists RH');
    }

    function closeModal(id) {
      document.getElementById(id).classList.remove('open');
    }

    buildGenericPanels();
    renderAll();
    autoInit();
    (function reveal() {
      const show = () => document.documentElement.classList.remove('booting');
      const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      Promise.race([fonts, new Promise(r => setTimeout(r, 600))]).then(() => requestAnimationFrame(show));
    })();
    if (window.claude && typeof window.claude.use === 'function') startHosted();
    else window.addEventListener('load', startHosted, { once: true });
      // ===== Icône de l'app (onglet, Dock, barre Safari) : monogramme OM aux couleurs de l'outil =====
    function omIconSvg(accent, rounded) {
      const hex = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#190bd5';
      const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
      const mix = (h, t, p) => '#' + rgb(h).map((v, i) => Math.round(v * (1 - p) + rgb(t)[i] * p).toString(16).padStart(2, '0')).join('');
      const lum = h => { const c = rgb(h).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
      const ink = (1.05 / (lum(hex) + .05)) >= 4.5 ? '#ffffff' : '#11131a';
      // Lettres tracées (pas de police) : le groupe « OM » est centré au calcul, horizontalement et verticalement
      const sw = 10, r = 14, mw = 22, gap = 6, h = 29;
      const total = 2 * r + sw + gap + mw + sw, x0 = (100 - total) / 2;
      const cx = x0 + r + sw / 2, m0 = x0 + 2 * r + sw + gap + sw / 2, m1 = m0 + mw;
      const top = 50 - h / 2, bot = 50 + h / 2, mid = top + h * .56;
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + mix(hex, '#ffffff', .2) + '"/><stop offset="1" stop-color="' + mix(hex, '#000000', .22) + '"/></linearGradient></defs>'
        + '<rect width="100" height="100"' + (rounded ? ' rx="22"' : '') + ' fill="url(#a)"/>'
        + (rounded ? '<rect x=".75" y=".75" width="98.5" height="98.5" rx="21.5" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.5"/>' : '')
        + '<g fill="none" stroke="' + ink + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"><circle cx="' + cx + '" cy="50" r="' + r + '"/>'
        + '<path d="M' + m0 + ' ' + bot + 'V' + top + 'L' + (m0 + mw / 2) + ' ' + mid + 'L' + m1 + ' ' + top + 'V' + bot + '"/></g></svg>';
    }
    function omSetIcons() {
      try {
        const acc = (state.config.colors || {}).accent || '#190bd5';
        const ic = document.querySelector('link[rel="icon"]');
        if (ic) { ic.type = 'image/svg+xml'; ic.href = 'data:image/svg+xml,' + encodeURIComponent(omIconSvg(acc, true)); }
        const th = document.getElementById('omTheme'); if (th) th.content = acc;
        if (typeof omRenderBrand === 'function') omRenderBrand();
        const img = new Image();
        img.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 180; c.getContext('2d').drawImage(img, 0, 0, 180, 180); document.getElementById('omTouch').href = c.toDataURL('image/png'); } catch (e) { } };
        img.src = 'data:image/svg+xml,' + encodeURIComponent(omIconSvg(acc, false));
      } catch (e) { }
    }
    const _omApplyColors = applyColors;
    applyColors = function () { _omApplyColors.apply(this, arguments); omSetIcons(); };
    omSetIcons();
  
    // ===== Photo du carnet : modifiable depuis l'en-tête =====
    function omLogoOk() { const l = (state.config && state.config.logo) || ''; return /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(l) ? l : ''; }
    function omRenderBrand() {
      const b = document.getElementById('brandPhoto'); if (!b) return;
      const logo = omLogoOk(), acc = (state.config.colors || {}).accent || '#190bd5';
      b.innerHTML = logo ? '<img class="brand-logo" alt="" src="' + logo + '" />' : '<span class="brand-logo">' + omIconSvg(acc, true) + '</span>';
      b.disabled = !!isReadonly;
      b.title = isReadonly ? '' : 'Modifier la photo';
    }
    function omPhotoClose() { const o = document.getElementById('omPhOv'); if (o) { o.remove(); const b = document.getElementById('brandPhoto'); if (b) b.focus(); } }
    function omPhotoPrev() {
      const p = document.getElementById('omPhPrev'); if (!p) return;
      const logo = omLogoOk(), acc = (state.config.colors || {}).accent || '#190bd5';
      p.innerHTML = logo ? '<img alt="Photo actuelle" src="' + logo + '" />' : omIconSvg(acc, false);
      const d = document.getElementById('omPhDel'); if (d) d.style.display = logo ? '' : 'none';
    }
    function omPhotoSave(url) { state.config.logo = url || ''; saveState(url ? 'Photo du carnet modifiée' : 'Photo du carnet retirée'); omRenderBrand(); omPhotoPrev(); }
    function omPhotoFile(file) {
      if (!file || !/^image\//.test(file.type)) { toast('Choisis un fichier image (PNG, JPEG, WebP…)'); return; }
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        try {
          if (!img.naturalWidth) throw new Error('vide');
          const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
          const m = Math.min(img.naturalWidth, img.naturalHeight);
          c.getContext('2d').drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, S, S);
          omPhotoSave(c.toDataURL(/png|svg|webp|gif/.test(file.type) ? 'image/png' : 'image/jpeg', .9));
          toast('Photo mise à jour');
        } catch (e) { toast('Cette image ne peut pas être lue'); }
        URL.revokeObjectURL(url);
      };
      img.onerror = () => { toast('Cette image ne peut pas être lue'); URL.revokeObjectURL(url); };
      img.src = url;
    }
    function omPhotoOpen() {
      if (isReadonly || document.getElementById('omPhOv')) return;
      const o = document.createElement('div'); o.className = 'om-ph-ov'; o.id = 'omPhOv'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'omPhT');
      o.innerHTML = '<div class="om-ph-box"><h2 id="omPhT">Photo du carnet</h2><p>Elle s’affiche en haut à gauche. L’image est recadrée au centre en carré : glisse-la ici ou choisis un fichier.</p><div class="om-ph-prev" id="omPhPrev"></div><input type="file" id="omPhFile" accept="image/*" hidden /><div class="om-ph-act"><button type="button" class="btn btn-primary" id="omPhPick">Choisir une image…</button><button type="button" class="btn btn-secondary" id="omPhDel">Retirer la photo</button><button type="button" class="btn btn-secondary" id="omPhClose">Fermer</button></div></div>';
      document.body.appendChild(o); omPhotoPrev();
      const f = document.getElementById('omPhFile'), pv = document.getElementById('omPhPrev');
      document.getElementById('omPhPick').onclick = () => f.click();
      document.getElementById('omPhDel').onclick = () => omPhotoSave('');
      document.getElementById('omPhClose').onclick = omPhotoClose;
      f.onchange = () => { omPhotoFile(f.files[0]); f.value = ''; };
      o.addEventListener('click', e => { if (e.target === o) omPhotoClose(); });
      o.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.stopPropagation(); omPhotoClose(); }
        if (e.key === 'Tab') { const t = [...o.querySelectorAll('button')].filter(x => x.offsetParent !== null || x.style.display !== 'none'); if (!t.length) return; const a = t[0], z = t[t.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
      });
      ['dragenter', 'dragover'].forEach(t => o.addEventListener(t, e => { e.preventDefault(); pv.classList.add('drag'); }));
      ['dragleave', 'drop'].forEach(t => o.addEventListener(t, e => { e.preventDefault(); pv.classList.remove('drag'); }));
      o.addEventListener('drop', e => omPhotoFile(e.dataTransfer && e.dataTransfer.files[0]));
      document.getElementById('omPhPick').focus();
    }
    (function () { const _ra = renderAll; renderAll = function () { _ra(); omRenderBrand(); }; })();
    omRenderBrand();
  
    // ===== Kit d'accueil : fiche du nouvel arrivant + textes prêts à copier =====
    const OM_TPL = {
      j7: { t: 'Mail de bienvenue (J-7)', v: "Objet : Bienvenue chez {entreprise}, {prenom} !\n\nBonjour {prenom},\n\nTon arrivée approche et toute l'équipe est ravie de t'accueillir le {date_arrivee} à {heure}, chez {entreprise}.\n\nPour ton premier jour :\n- Où : {adresse}\n- Qui t'accueille : {accueil}\n- Ton manager : {manager} ({equipe})\n- Ton binôme : {binome}\n- Télétravail : {teletravail}\n\nPrévois une pièce d'identité. Si tu as une question d'ici là, réponds simplement à ce mail.\n\n{signature}" },
      it: { t: 'Demande IT (matériel et accès)', v: "Objet : Arrivée de {prenom} {nom} le {date_arrivee} : matériel et accès\n\nBonjour,\n\n{prenom} {nom} rejoint l'équipe {equipe} le {date_arrivee} en tant que {poste} (manager : {manager}).\n\nMerci de préparer :\n- le matériel : poste de travail, écran et accessoires. Besoin spécifique : {materiel}\n- les accès : adresse e-mail, messagerie d'équipe, outils métiers, listes de diffusion\n- un poste prêt et testé la veille de son arrivée\n\nPeux-tu me confirmer que tout sera prêt pour le {veille} ?\n\n{signature}" },
      annonce: { t: "Annonce à l'équipe (jour J)", v: "Bonne nouvelle : {prenom} {nom} nous rejoint {date_arrivee} en tant que {poste}, dans l'équipe {equipe}, sous la responsabilité de {manager}. {binome} sera son binôme pour ses premières semaines.\n\nRendez-vous à {heure} pour l'accueil : venez lui dire bonjour !\n\n{signature}" },
      q7: { t: 'Questionnaire de première semaine (J+7)', v: "Objet : Ta première semaine, {prenom}\n\nBonjour {prenom},\n\nUne semaine déjà ! Quelques questions rapides pour savoir comment ça se passe :\n\n1. Comment s'est passée ta première semaine, en un mot ?\n2. Qu'est-ce qui t'a le plus aidé ?\n3. Qu'est-ce qui t'a manqué ou surpris ?\n4. As-tu tout ce qu'il te faut (matériel, accès, informations) ?\n5. Te sens-tu à l'aise avec ton équipe et ton binôme ?\n6. Un point à améliorer dans notre accueil ?\n\nMerci !\n\n{signature}" }
    };
    const OM_F = [['poste', 'Poste'], ['equipe', 'Équipe'], ['manager', 'Manager'], ['binome', 'Binôme'], ['accueil', 'Accueil le jour J (qui ?)'], ['heure', "Heure d'arrivée"], ['teletravail', 'Jours de télétravail'], ['materiel', 'Matériel spécifique']];
    const OM_H = [['entreprise', "Nom de l'entreprise"], ['adresse', 'Adresse et accès (étage, badge, transports)'], ['signature', 'Signature des mails']];
    function omKitData(cl) {
      const house = (state.config.house = state.config.house || {}), kit = (cl.kit = cl.kit || {});
      const name = ((typeof checklistPersonName === 'function' && checklistPersonName(cl)) || String(cl.title || '').replace(/^Onboarding\s*[–—-]?\s*/i, '')).trim();
      const parts = name.split(/\s+/).filter(Boolean);
      const fmt = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
      const eve = cl.refDate ? fmt(addDaysStr(cl.refDate, -1)) : '';
      return { prenom: parts[0] || '', nom: parts.slice(1).join(' '), date_arrivee: fmt(cl.refDate), veille: eve, ...house, ...kit };
    }
    const OM_L = { prenom: 'prénom', nom: 'nom', date_arrivee: "date d'arrivée", veille: "date d'arrivée", entreprise: "nom de l'entreprise", adresse: 'adresse et accès', signature: 'signature' };
    function omKitFill(tpl, data, miss) {
      return tpl.replace(/\{(\w+)\}/g, (m, k) => {
        if (data[k]) return data[k];
        const lab = OM_L[k] || (OM_F.find(f => f[0] === k) || [])[1] || k; miss.add(lab);
        return '[à compléter : ' + lab + ']';
      });
    }
    function omKitRender(cl) {
      const data = omKitData(cl), miss = new Set(), tpls = state.config.mailTpl || {};
      Object.keys(OM_TPL).forEach(k => {
        const ta = document.getElementById('omK_' + k); if (ta) ta.value = omKitFill(tpls[k] || OM_TPL[k].v, data, miss);
      });
      document.getElementById('omKMiss').textContent = miss.size ? 'À compléter : ' + [...miss].join(', ') + '.' : 'Rien à compléter.';
    }
    function omKitCopy(k) {
      const ta = document.getElementById('omK_' + k);
      (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).catch(() => { ta.select(); document.execCommand('copy'); }).then(() => toast('Texte copié'), () => toast('Texte copié'));
    }
    function omKitMail(k) {
      const v = document.getElementById('omK_' + k).value, m = v.match(/^Objet\s*:\s*(.*)\n+/);
      location.href = 'mailto:?subject=' + encodeURIComponent(m ? m[1] : '') + '&body=' + encodeURIComponent(m ? v.slice(m[0].length) : v);
    }
    function omKitOpen(cIdx) {
      const cl = state.checklists[cIdx]; if (!cl || isReadonly || document.getElementById('omKitOv')) return;
      const kit = (cl.kit = cl.kit || {}), house = (state.config.house = state.config.house || {}), tp = state.config.mailTpl = state.config.mailTpl || {};
      const inp = (o, id, lab, store) => '<div><label for="' + id + '">' + lab + '</label><input class="form-control" id="' + id + '" data-s="' + store + '" data-k="' + o + '" value="' + esc((store === 'kit' ? kit : house)[o] || '') + '" /></div>';
      const o = document.createElement('div'); o.className = 'om-ph-ov om-kit'; o.id = 'omKitOv'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'omKT');
      o.innerHTML = '<div class="om-ph-box"><h2 id="omKT">Kit d’accueil – ' + esc(omKitData(cl).prenom + ' ' + omKitData(cl).nom) + '</h2><p>La date d’arrivée et le nom viennent de la checklist. Remplis ce que tu sais : les textes se mettent à jour, et ce qui manque est signalé.</p>'
        + '<h3>Le nouvel arrivant</h3><div class="g">' + OM_F.map(f => inp(f[0], 'omF_' + f[0], f[1], 'kit')).join('') + '</div>'
        + '<h3>Infos de la maison <span class="item-sub">(communes à toutes les arrivées)</span></h3><div class="g">' + OM_H.map(f => inp(f[0], 'omF_' + f[0], f[1], 'house')).join('') + '</div>'
        + '<h3>Textes prêts à copier</h3>' + Object.keys(OM_TPL).map(k => '<div class="blk"><header><strong>' + OM_TPL[k].t + '</strong><span><button type="button" class="btn btn-secondary btn-sm" data-c="' + k + '">Copier</button> ' + (k === 'annonce' ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-m="' + k + '">Ouvrir dans la messagerie</button>') + '</span></header><textarea class="form-control" id="omK_' + k + '" aria-label="' + OM_TPL[k].t + '"></textarea></div>').join('')
        + '<p class="warn" id="omKMiss"></p><p class="warn"><strong>À vérifier :</strong> relis chaque texte avant envoi. Rien n’est envoyé automatiquement, et ne mets ici aucune donnée sensible (santé, salaire, coordonnées bancaires, adresse personnelle).</p>'
        + '<details><summary>Modifier les modèles</summary><p class="item-sub">Champs : {prenom} {nom} {poste} {equipe} {manager} {binome} {accueil} {heure} {teletravail} {materiel} {date_arrivee} {veille} {entreprise} {adresse} {signature}</p>'
        + Object.keys(OM_TPL).map(k => '<label for="omT_' + k + '">' + OM_TPL[k].t + '</label><textarea class="form-control" id="omT_' + k + '" data-t="' + k + '">' + esc(tp[k] || OM_TPL[k].v) + '</textarea>').join('')
        + '<button type="button" class="btn btn-secondary btn-sm" id="omKReset" style="margin-top:8px">Rétablir les modèles d’origine</button></details>'
        + '<div class="om-ph-act" style="margin-top:14px"><button type="button" class="btn btn-primary" id="omKClose">Fermer</button></div></div>';
      document.body.appendChild(o); omKitRender(cl);
      const close = () => { o.remove(); renderAll(); };
      o.querySelectorAll('input[data-k]').forEach(e => { e.addEventListener('input', () => { (e.dataset.s === 'kit' ? kit : house)[e.dataset.k] = e.value.trim(); omKitRender(cl); }); e.addEventListener('change', () => saveState()); });
      o.querySelectorAll('textarea[data-t]').forEach(e => { e.addEventListener('input', () => { tp[e.dataset.t] = e.value; omKitRender(cl); }); e.addEventListener('change', () => saveState()); });
      o.querySelectorAll('[data-c]').forEach(b => b.onclick = () => omKitCopy(b.dataset.c));
      o.querySelectorAll('[data-m]').forEach(b => b.onclick = () => omKitMail(b.dataset.m));
      document.getElementById('omKReset').onclick = () => { Object.keys(tp).forEach(k => delete tp[k]); Object.keys(OM_TPL).forEach(k => { document.getElementById('omT_' + k).value = OM_TPL[k].v; }); saveState(); omKitRender(cl); };
      document.getElementById('omKClose').onclick = close;
      o.addEventListener('click', e => { if (e.target === o) close(); });
      o.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      document.getElementById('omF_poste').focus();
    }
  
    // étapes de checklist à échéance (dates calculées par l'outil), affichées dans « Ma semaine »
    function omSteps(wk) {
      const out = [];
      state.checklists.forEach((cl, c) => cl.tasks.forEach((t, i) => {
        let dd = null; try { dd = taskDue(cl, t); } catch (e) { }
        if (dd && dd <= wk && !isTaskDone(t)) out.push({ step: 1, c, i, title: cl.title + ' · ' + t.text, due: dd, owner: t.owner || '', rec: '' });
      }));
      return out;
    }

    // ===== Ma semaine : tâches, récurrences, relances =====
    (function () {
      const T = () => toDateStr(new Date());
      const tasks = () => (state.tasks = Array.isArray(state.tasks) ? state.tasks : []);
      const fmt = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
      const RL = { w: 'chaque semaine', m: 'chaque mois', q: 'chaque trimestre', y: 'chaque année' };
      function nxt(d, r) {
        const x = parseDateStr(d);
        if (r === 'w') x.setDate(x.getDate() + 7); else if (r === 'm') x.setMonth(x.getMonth() + 1);
        else if (r === 'q') x.setMonth(x.getMonth() + 3); else x.setFullYear(x.getFullYear() + 1);
        return toDateStr(x);
      }
      window.omTask = function (a, id) {
        if (isReadonly) return;
        const el = k => document.getElementById(k);
        if (a === 'add') {
          const title = el('omTitle').value.trim();
          if (!title) { el('omTitle').focus(); return; }
          tasks().push({ id: 'tk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, due: el('omDue').value || '', owner: el('omOwner').value.trim(), rec: el('omRec').value });
          el('omTitle').value = ''; el('omDue').value = ''; el('omRec').value = '';
          saveState('Nouvelle tâche'); el('omTitle').focus(); return;
        }
        if (a === 'relance') {
          const it = state.items.find(i => i.id === id);
          if (it) { it.relanceLog = [{ d: T(), ch: it.relanceChannel || '' }].concat(it.relanceLog || []).slice(0, 5); it.relance = addDaysStr(T(), 3); saveState('Relance repoussée'); }
          return;
        }
        if (a === 'open') { const it = state.items.find(i => i.id === id); if (it) openItemModal(it.type, it.id); return; }
        const i = tasks().findIndex(t => t.id === id); if (i < 0) return;
        const t = tasks()[i];
        if (a === 'del') tasks().splice(i, 1);
        if (a === 'done') {
          if (t.rec) { let n = nxt(t.due || T(), t.rec), g = 0; while (n <= T() && g++ < 500) n = nxt(n, t.rec); t.due = n; }
          else tasks().splice(i, 1);
        }
        saveState('Tâche mise à jour');
      };
      function row(t) {
        const d = t.due, cls = d && d < T() ? 'late' : d === T() ? 'today' : '';
        const meta = [d ? (d < T() ? 'En retard · ' : '') + fmt(d) : 'Sans date', t.owner, t.rec ? '⟳ ' + RL[t.rec] : ''].filter(Boolean).join(' · ');
        return `<div class="om-row ${cls}"><button type="button" class="btn btn-secondary btn-sm" title="Terminer" onclick="${t.step ? `toggleTask(${t.c},${t.i})` : `omTask('done','${t.id}')`}">✓</button><div class="t"><div>${esc(t.title)}</div><div class="m">${esc(meta)}</div></div>${t.step ? '' : `<button type="button" class="om-x" title="Supprimer" onclick="omTask('del','${t.id}')">×</button>`}</div>`;
      }
      function relRow(i) {
        const late = i.relance < T();
        return `<div class="om-row ${late ? 'late' : i.relance === T() ? 'today' : ''}"><div class="t"><div>Relancer : ${esc(i.name)}</div><div class="m">${esc([late ? 'En retard' : 'Relance', fmt(i.relance), i.relanceChannel ? 'par ' + i.relanceChannel : '', i.blockedBy, i.blockedNote].filter(Boolean).join(' · '))}</div>${(i.relanceLog || []).length ? '<div class="m">Déjà relancé : ' + esc(i.relanceLog.map(r => fmt(r.d) + (r.ch ? ' (' + r.ch + ')' : '')).join(' · ')) + '</div>' : ''}</div><button type="button" class="btn btn-secondary btn-sm" onclick="omTask('open','${i.id}')">Ouvrir</button><button type="button" class="btn btn-secondary btn-sm" onclick="omTask('relance','${i.id}')">Relancé +3 j</button></div>`;
      }
      window.renderMyWeek = function () {
        const box = document.getElementById('omWeekList'); if (!box) return;
        document.getElementById('omAdd').style.display = isReadonly ? 'none' : '';
        const today = T(), wk = addDaysStr(today, 7);
        const ts = tasks().concat(omSteps(wk)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
        const rel = state.items.filter(i => i.relance && i.status === 'Bloqué' && !isItemClosed(i) && i.relance <= wk).sort((a, b) => a.relance.localeCompare(b.relance));
        const g = [
          ['En retard', ts.filter(t => t.due && t.due < today)],
          ["Aujourd'hui", ts.filter(t => t.due === today)],
          ['Cette semaine', ts.filter(t => t.due > today && t.due <= wk)],
          ['Plus tard / sans date', ts.filter(t => !t.due || t.due > wk)]
        ];
        const LIM = 5, ex = (window.omExp = window.omExp || {});
        const lst = (k, arr, fn) => arr.slice(0, ex[k] ? arr.length : LIM).map(fn).join('') + (arr.length > LIM ? `<button type="button" class="btn btn-secondary btn-sm" aria-expanded="${!!ex[k]}" onclick="omExp['${k}']=!omExp['${k}'];renderMyWeek()">${ex[k] ? 'Réduire' : 'Voir tout (' + arr.length + ')'}</button>` : '');
        let h = rel.length ? `<div class="om-grp"><h3>À relancer (${rel.length})</h3>${lst('rel', rel, relRow)}</div>` : '';
        g.forEach(([l, a], gi) => { if (a.length) h += `<div class="om-grp"><h3>${l} (${a.length})</h3>${lst('g' + gi, a, row)}</div>`; });
        box.innerHTML = h || '<p class="om-empty">Rien à faire pour le moment.</p>';
        const dl = document.getElementById('omOwners');
        if (dl) dl.innerHTML = [...new Set(ts.map(t => t.owner).filter(Boolean))].map(o => `<option value="${esc(o)}">`).join('');
      };
      const _ra = renderAll; renderAll = function () { _ra(); renderMyWeek(); };
      const _om = openItemModal;
      openItemModal = function (type, id, prefill) {
        _om(type, id, prefill);
        const it = id ? state.items.find(x => x.id === id) : null;
        const r = document.getElementById('itemRelance'); if (r) r.value = (it && it.relance) || '';
        const st = document.getElementById('itemStatus'), g = document.getElementById('itemRelanceGroup');
        if (st && g) { const sync = () => { g.style.display = st.value === 'Bloqué' ? '' : 'none'; }; st.addEventListener('change', sync); sync(); }
      };
      document.getElementById('omTitle').addEventListener('keydown', e => { if (e.key === 'Enter') omTask('add'); });
      document.addEventListener('keydown', e => {
        const tg = (e.target.tagName || '').toLowerCase();
        if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey && !['input', 'textarea', 'select'].includes(tg) && !isReadonly) {
          e.preventDefault(); switchTab('accueil'); document.getElementById('omTitle').focus();
        }
      });
      renderMyWeek();
    })();


    // ===== Lisibilité et accessibilité =====
    (function () {
      const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      const onAccent = () => {
        const a = ((state.config.colors || {}).accent || '#190bd5');
        if (!/^#[0-9a-f]{6}$/i.test(a)) return;
        document.documentElement.style.setProperty('--on-accent', cr('#ffffff', a) >= cr('#11131a', a) ? '#ffffff' : '#11131a');
      };
      const isDark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); };
      const _pc = pctColor;
      pctColor = p => { const c = _pc(p); return isDark() ? c : `color-mix(in srgb, ${c} 60%, #000)`; };
      const icon = /^[×✕‹›✎↑↓⋮🔍🖨️⚙️📅]*$/u, names = { '×': 'Supprimer', '✕': 'Supprimer', '‹': 'Précédent', '›': 'Suivant', '↑': 'Monter', '↓': 'Descendre' };
      function a11y() {
        onAccent();
        document.querySelectorAll('button:not([aria-label])').forEach(b => {
          const t = b.textContent.trim();
          if (!/[A-Za-zÀ-ÿ0-9]/.test(t)) b.setAttribute('aria-label', b.title || names[t] || 'Action');
        });
        document.querySelectorAll('.form-group').forEach(g => {
          const l = g.querySelector('label'), c = g.querySelector('input:not([type=checkbox]):not([type=hidden]),select,textarea');
          if (l && c && !c.getAttribute('aria-label') && !(c.labels && c.labels.length)) c.setAttribute('aria-label', l.textContent.trim());
        });
        document.querySelectorAll('input:not([type=checkbox]):not([type=hidden]):not([aria-label]),select:not([aria-label]),textarea:not([aria-label])').forEach(e => {
          if (!(e.labels && e.labels.length)) { const l = e.placeholder || e.title || (e.type === 'date' ? 'Date' : ''); if (l) e.setAttribute('aria-label', l); }
        });
        const tw = document.getElementById('toastWrap'); if (tw) { tw.setAttribute('role', 'status'); tw.setAttribute('aria-live', 'polite'); }
      }
      const _ra = renderAll; renderAll = function () { _ra(); a11y(); };
      a11y();
    })();


    // ===== Onglets : centrer l'onglet actif =====
    (function () {
      function center() {
        ['.sub-nav', '.bottom-nav'].forEach(sel => {
          const box = document.querySelector(sel); if (!box) return;
          const b = box.querySelector('.active'); if (!b) return;
          box.scrollLeft = Math.max(0, b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2);
        });
      }
      const _ra = renderAll; renderAll = function () { _ra(); center(); };
      center();
    })();
  
    // ===== Continuité : relances (canal, journal), pièce archivée, fiches réflexes imprimables =====
    (function () {
      const ARCH = ['admin', 'devis', 'sinistres', 'bail', 'flotte', 'notes_frais'];
      const _o = openItemModal;
      openItemModal = function (type, id, prefill) {
        _o(type, id, prefill);
        const it = id ? state.items.find(x => x.id === id) : null, t = (it && it.type) || type;
        const ch = document.getElementById('itemRelanceCh'); if (ch) ch.value = (it && it.relanceChannel) || '';
        const a = document.getElementById('itemArchived'); if (a) a.checked = !!(it && it.archived);
        const g = document.getElementById('itemArchivedGroup'); if (g) g.style.display = ARCH.includes(t) ? '' : 'none';
      };
    })();
    function omPrintReflexes() {
      const list = state.items.filter(i => i.type === 'procedures' && i.category === 'Urgence & continuité' && !isItemClosed(i));
      if (!list.length) { toast('Aucune fiche réflexe : ajoute une procédure de catégorie « Urgence & continuité ».'); return; }
      const old = document.getElementById('omPrint'); if (old) old.remove();
      const o = document.createElement('div'); o.id = 'omPrint';
      o.innerHTML = '<h1>Fiches réflexes</h1><p>Imprimé le ' + new Date().toLocaleDateString('fr-FR') + '</p>' + list.map(i => '<section><h2>' + esc(i.name) + '</h2>' + ((i.x && i.x.contact) ? '<p><strong>Contact d’urgence :</strong> ' + esc(i.x.contact) + '</p>' : '') + (i.notes ? '<p>' + esc(i.notes) + '</p>' : '') + ((i.tasks || []).length ? '<ol>' + i.tasks.map(t => '<li>' + esc(t.text) + '</li>').join('') + '</ol>' : '') + '</section>').join('');
      document.body.appendChild(o);
      const done = () => { o.remove(); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done); window.print();
    }
    function omReflexBtn() {
      const h = document.querySelector('#tab-procedures .section-head');
      if (h && !document.getElementById('omPrintBtn')) { const b = document.createElement('button'); b.id = 'omPrintBtn'; b.type = 'button'; b.className = 'btn btn-secondary btn-sm'; b.textContent = '🖨️ Imprimer les fiches réflexes'; b.onclick = omPrintReflexes; h.appendChild(b); }
    }
    (function () { const _ra = renderAll; renderAll = function () { _ra(); omReflexBtn(); }; })();
    omReflexBtn();
  
    // ===== Indicateurs : courbes cible / réel, pastilles d'état, santé par espace =====
    const omOpen = i => { const d = TYPES[i.type] || {}; return !((d.done || []).includes(i.status) || (d.closed || []).includes(i.status)); };
    function omSpark(actual, target, label) {
      const all = actual.concat(target || []).filter(v => isFinite(v)), mx = Math.max(1, ...all), W = 120, H = 40, n = Math.max(actual.length, (target || []).length);
      const pt = (v, k) => (n < 2 ? W / 2 : 4 + k * (W - 8) / (n - 1)).toFixed(1) + ',' + (H - 4 - (v / mx) * (H - 8)).toFixed(1);
      const line = (a, dash, col) => a.length < 2 ? '' : '<polyline fill="none" stroke="' + col + '" stroke-width="2" ' + (dash ? 'stroke-dasharray="3 3" ' : '') + 'stroke-linecap="round" stroke-linejoin="round" points="' + a.map(pt).join(' ') + '"/>';
      const last = actual.length ? '<circle cx="' + pt(actual[actual.length - 1], actual.length - 1).split(',')[0] + '" cy="' + pt(actual[actual.length - 1], actual.length - 1).split(',')[1] + '" r="3" fill="var(--accent-t)"/>' : '';
      return '<svg class="om-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(label) + '">' + line(target || [], true, 'var(--text-muted)') + line(actual, false, 'var(--accent-t)') + last + '</svg>';
    }
    const omChip = (c, t) => '<span class="om-chip ' + c + '">' + t + '</span>';
    function omKpiRender() {
      const box = document.getElementById('omKpis'), hb = document.getElementById('omHealth'); if (!box || !hb) return;
      try {
        const now = new Date(), items = visibleItems(), cards = [];
        // 1. Budget : consommé réel vs répartition linéaire
        const P = fiscalPeriod(), lines = budgetLines(), annual = lines.reduce((a, l) => a + (lineAnnual(l) || 0), 0);
        if (annual > 0) {
          const months = Math.max(1, Math.min(12, (now.getFullYear() - P.start.getFullYear()) * 12 + now.getMonth() - P.start.getMonth() + 1));
          let cum = 0; const act = [], tgt = [];
          for (let k = 0; k < months; k++) {
            const Pm = { start: new Date(P.start.getFullYear(), P.start.getMonth() + k, 1), end: new Date(P.start.getFullYear(), P.start.getMonth() + k + 1, 1) };
            cum += items.reduce((a, i) => a + (itemBudget(i, Pm).spent || 0), 0); act.push(cum); tgt.push(annual * (k + 1) / 12);
          }
          const pct = Math.round(100 * cum / annual), el = Math.round(100 * (now - P.start) / (P.end - P.start));
          const st = pct <= el + 5 ? ['ok', 'En bonne voie'] : pct <= el + 15 ? ['warn', 'À surveiller'] : ['bad', 'À risque'];
          cards.push('<div class="om-k"><h4>Budget consommé' + omChip(st[0], st[1]) + '</h4><div class="om-big">' + pct + ' %</div><div class="m">de l’exercice écoulé : ' + el + ' %</div>' + omSpark(act, tgt, 'Budget consommé : ' + pct + ' % pour ' + el + ' % de l’exercice écoulé') + '</div>');
        } else cards.push('<div class="om-k"><h4>Budget consommé' + omChip('neutral', 'À configurer') + '</h4><div class="m">Aucune famille budgétaire définie : ajoute-les dans Budgets pour suivre le consommé.</div></div>');
        // 2. Demandes : résolues (réel) vs créées (pointillés) sur 8 semaines
        const dem = items.filter(i => i.type === 'demandes'), wk = [], cr = [], rs = [];
        for (let w = 7; w >= 0; w--) {
          const e = new Date(now.getTime() - w * 7 * 864e5), b = new Date(e.getTime() - 7 * 864e5);
          cr.push(dem.filter(i => { const c = new Date(i.createdAt); return c > b && c <= e; }).length);
          rs.push(dem.filter(i => !omOpen(i) && (c => c > b && c <= e)(new Date(i.statusChangedAt))).length);
        }
        const open = dem.filter(omOpen).length, c4 = cr.slice(-4).reduce((a, b) => a + b, 0), r4 = rs.slice(-4).reduce((a, b) => a + b, 0);
        const st2 = open === 0 ? ['ok', 'Rien en attente'] : r4 >= c4 ? ['ok', 'Sous contrôle'] : r4 >= c4 - 2 ? ['warn', 'À surveiller'] : ['bad', 'Ça s’accumule'];
        cards.push('<div class="om-k"><h4>Demandes' + omChip(st2[0], st2[1]) + '</h4><div class="om-big">' + open + '</div><div class="m">ouvertes · 4 dernières semaines : ' + c4 + ' créées, ' + r4 + ' résolues</div>' + omSpark(rs, cr, 'Demandes résolues par semaine (trait plein) comparées aux demandes créées (pointillés), sur 8 semaines') + '</div>');
        // 3. Fiches à mettre à jour (plus de 14 jours sans modification)
        const stale = items.filter(i => POLES.some(p => p.type === i.type) && omOpen(i) && (now - new Date(i.updatedAt || i.createdAt)) > 14 * 864e5).map(i => ({ n: i.name, d: Math.floor((now - new Date(i.updatedAt || i.createdAt)) / 864e5) })).sort((a, b) => b.d - a.d);
        const st3 = !stale.length ? ['ok', 'Tout est à jour'] : stale.length <= 3 ? ['warn', 'À mettre à jour'] : ['bad', 'En retard'];
        cards.push('<div class="om-k"><h4>Fiches à mettre à jour' + omChip(st3[0], st3[1]) + '</h4><div class="om-big">' + stale.length + '</div><div class="m">ouvertes sans modification depuis plus de 14 jours' + (stale.length ? ' : ' + stale.slice(0, 3).map(x => esc(x.n) + ' (' + x.d + ' j)').join(', ') : '') + '</div></div>');
        box.innerHTML = cards.join('');
        // Santé par espace
        hb.innerHTML = ['batiment', 'equipe', 'it', 'contrats'].map(key => {
          const sp = SPACES.find(x => x.key === key), op = items.filter(i => TYPES[i.type].space === key && POLES.some(p => p.type === i.type) && omOpen(i));
          const bl = op.filter(i => i.status === 'Bloqué').length, ur = op.filter(i => i.status !== 'Bloqué' && (() => { try { const d = deadlineInfo(i); return d && d.level === 'high'; } catch (e) { return false; } })()).length;
          const ok = op.length ? Math.round(100 * (op.length - bl - ur) / op.length) : 100, col = ok >= 80 ? 'var(--success-t)' : ok >= 60 ? 'var(--warning-t)' : 'var(--danger-t)';
          return '<div class="om-k"><h4>' + sp.icon + ' ' + esc(sp.label) + '</h4><div class="om-big">' + ok + ' %</div><div class="om-bar" role="img" aria-label="' + ok + ' % des fiches ouvertes sans blocage ni urgence"><i style="width:' + ok + '%;background:' + col + '"></i></div><div class="m">' + (op.length ? op.length + ' ouvertes' + (bl ? ' · ' + bl + ' bloquée' + (bl > 1 ? 's' : '') : '') + (ur ? ' · ' + ur + ' échéance' + (ur > 1 ? 's' : '') + ' urgente' + (ur > 1 ? 's' : '') : '') + (!bl && !ur ? ' · tout est à jour' : '') : 'Aucune fiche ouverte') + '</div></div>';
        }).join('');
      } catch (e) { box.innerHTML = '<p class="om-empty">Indicateurs indisponibles.</p>'; }
    }
    (function () { const _ra = renderAll; renderAll = function () { _ra(); omKpiRender(); }; })();
    omKpiRender();

    // Backup périodique toutes les 5 minutes (même sans modification)
    setInterval(() => {
      if (!IS_READER && !IS_DEMO && Date.now() - lastBackupAt > BACKUP_INTERVAL) {
        createBackup();
      }
    }, BACKUP_INTERVAL);

    // Modale des backups
    function showBackupsModal() {
      const backups = listBackups();
      const box = document.getElementById('backupsList');
      if (!box) return;
      if (backups.length === 0) {
        box.innerHTML = '<p class="item-sub">Aucun backup pour le moment. Les backups sont créés automatiquement toutes les 5 minutes.</p>';
      } else {
        box.innerHTML = backups.map(b => {
          const dateStr = b.date.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          const itemCount = (b.data.items || []).length;
          return `<div class="item-row" style="margin-bottom:8px;">
            <div class="item-main">
              <span class="item-title">Backup du ${dateStr}</span>
              <span class="item-sub">${itemCount} fiche(s)</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick="restoreBackup('${b.key}')">Restaurer</button>
          </div>`;
        }).join('');
      }
      openModal('backupsModal');
    }
