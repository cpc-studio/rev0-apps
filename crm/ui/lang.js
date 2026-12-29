/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "{n} days": "{n} jours",
    "1 day": "1 jour",
    "in {n} deal": "dans {n} affaire",
    "in {n} deals": "dans {n} affaires",
    "1 contact": "1 contact",
    "{n} contacts": "{n} contacts",
    "1 company": "1 entreprise",
    "{n} companies": "{n} entreprises",
    "{shown} of {all}": "{shown} sur {all}",
    "Show {n} more": "En afficher {n} de plus",
    "Could not show more": "Impossible d'en afficher plus",
    "Try again": "Réessayer",
    "Close": "Fermer",
    "Clear the search": "Effacer la recherche",
    "Lead": "Prospect",
    "Qualified": "Qualifié",
    "Proposal": "Proposition",
    "Won": "Gagné",
    "today": "aujourd'hui",
    "1 day ago": "il y a 1 jour",
    "{n} days ago": "il y a {n} jours",
    "Stage": "Étape",
    "Something went wrong.": "Une erreur s'est produite.",
    " (the app is not allowed to do this yet)": " (l'application n'y est pas encore autorisée)",
    " (the board could not be reached, try again)": " (le tableau est injoignable, réessayez)",
    "Dismiss": "Ignorer",
    "Delete": "Supprimer",
    "Delete {name}?": "Supprimer {name} ?",
    "Delete them": "Supprimer la personne",
    "Delete it": "Supprimer",
    "{name} is deleted": "Supprimé : {name}",
    "1 note goes too": "1 note part aussi",
    "{n} notes go too": "{n} notes partent aussi",
    "1 deal stays, without its contact": "1 affaire reste, sans son contact",
    "{n} deals stay, without their contact": "{n} affaires restent, sans leur contact",
    "1 mail waiting is not sent": "1 mail en attente n'est pas envoyé",
    "{n} mails waiting are not sent": "{n} mails en attente ne sont pas envoyés",
    "1 earlier follow up goes too": "1 ancienne relance part aussi",
    "{n} earlier follow ups go too": "{n} anciennes relances partent aussi",
    "Their emails and numbers go too: nothing of them stays in the CRM.": "Ses e-mails et ses numéros partent aussi : il ne reste rien de cette personne dans le CRM.",
    "1 contact stays, without a company": "1 contact reste, sans entreprise",
    "{n} contacts stay, without a company": "{n} contacts restent, sans entreprise",
    "1 deal stays, without a company": "1 affaire reste, sans entreprise",
    "{n} deals stay, without a company": "{n} affaires restent, sans entreprise",
    "What you wrote about it goes too.": "Ce que vous avez écrit à son sujet part aussi.",
    "Delete the deal {title}?": "Supprimer l'affaire {title} ?",
    "1 note stays with its contact": "1 note reste sur la fiche du contact",
    "{n} notes stay with their contact": "{n} notes restent sur la fiche du contact",
    "1 follow up not sent yet stays in Follow ups": "1 relance pas encore envoyée reste dans Relances",
    "{n} follow ups not sent yet stay in Follow ups": "{n} relances pas encore envoyées restent dans Relances",
    "Save": "Enregistrer",
    "Could not delete: {why}": "Suppression impossible : {why}",
    "Fill in {fields} first.": "Remplissez d'abord {fields}.",
    " and ": " et ",
    "Could not save: {why}": "Enregistrement impossible : {why}",
    "Somebody changed this too": "Quelqu'un a aussi changé ceci",
    "Nothing is saved yet. Pick what to keep.": "Rien n'est encore enregistré. Choisissez ce qu'il faut garder.",
    "What it says now": "Ce qui est écrit maintenant",
    "What you wrote": "Ce que vous avez écrit",
    "Empty": "Vide",
    "Back": "Retour",
    "a moment ago": "à l'instant",
    "An agent changed it {when}.": "Un agent l'a changé {when}.",
    "It was changed in the CRM {when}.": "Cela a été changé dans le CRM {when}.",
    "Another app changed it {when}.": "Une autre application l'a changé {when}.",
    "It was changed since you opened this.": "Cela a été changé depuis que vous avez ouvert cette fiche.",
    "This person was deleted meanwhile, so nothing was saved.": "Cette personne a été supprimée entre-temps, rien n'a donc été enregistré.",
    "This company was deleted meanwhile, so nothing was saved.": "Cette entreprise a été supprimée entre-temps, rien n'a donc été enregistré.",
    "This deal was deleted meanwhile, so nothing was saved.": "Cette affaire a été supprimée entre-temps, rien n'a donc été enregistré.",
    "Type a name": "Écrivez un nom",
    "Add {name} as a contact": "Ajouter {name} aux contacts",
    "A new contact, saved with this form": "Un nouveau contact, enregistré avec ce formulaire",
    "No contact of that name": "Aucun contact de ce nom",
    "Add {name} as a company": "Ajouter l'entreprise {name}",
    "A new company, saved with this form": "Une nouvelle entreprise, enregistrée avec ce formulaire",
    "No company of that name": "Aucune entreprise de ce nom",
    "The first {n}. Type more letters to find the others.": "Les {n} premiers. Écrivez plus de lettres pour trouver les autres.",
    "{n} have this name: pick one of them.": "{n} portent ce nom : choisissez dans la liste.",
    "Pick a name from the list, or add this one.": "Choisissez un nom dans la liste, ou ajoutez celui-ci.",
    "Pick “{name}” from the list, or add them there.": "Choisissez « {name} » dans la liste, ou ajoutez ce nom depuis la liste.",
    "Add your first company": "Ajouter votre première entreprise",
    "Add a contact": "Ajouter un contact",
    "This page runs inside the board: open the CRM app from the navigation.":
      "Cette page fonctionne dans le tableau : ouvrez l'application CRM depuis la navigation.",
    "Could not read what became of your follow ups":
      "Impossible de lire ce que sont devenues vos relances",
    "The app will not refresh on its own": "L'application ne s'actualisera pas toute seule",
    "Edit company": "Modifier l'entreprise",
    "Add a company": "Ajouter une entreprise",
    "Save company": "Enregistrer l'entreprise",
    "Add company": "Ajouter une entreprise",
    "Name": "Nom",
    "Website": "Site web",
    "Such as example.com": "Par exemple example.com",
    "Notes": "Notes",
    "Companies": "Entreprises",
    "Edit": "Modifier",
    "Contacts": "Contacts",
    "Add contact": "Ajouter un contact",
    "Deals": "Affaires",
    "Mark as won": "Marquer comme gagnée",
    "Marked as won": "Marquée comme gagnée",
    "Add deal": "Ajouter une affaire",
    "No deals with {name} yet.": "Aucune affaire avec {name} pour l'instant.",
    "Note": "Note",
    "Mail": "Mail",
    "Call": "Appel",
    "Edit contact": "Modifier le contact",
    "Save contact": "Enregistrer le contact",
    "Email": "E-mail",
    "Phone": "Téléphone",
    "Job title": "Fonction",
    "Company": "Entreprise",
    "The email does not look like an address.": "L'e-mail ne ressemble pas à une adresse.",
    "Could not open the contact form": "Impossible d'ouvrir le formulaire du contact",
    " at ": " chez ",
    "No deal": "Aucune affaire",
    "Kind": "Type",
    "Deal": "Affaire",
    "Title": "Titre",
    "Last reply": "Dernière réponse",
    "No reply yet": "Pas encore de réponse",
    "Could not add the note": "Impossible d'ajouter la note",
    "Could not open a mail": "Impossible d'ouvrir un e-mail",
    "No reply yet, added {when}": "Pas encore de réponse, ajout {when}",
    "No contact yet": "Pas encore de contact",
    "Needs a follow up": "À relancer",
    "Could not move the deal to {stage}": "Impossible de passer l'affaire à {stage}",
    "Somebody moved it to {stage} {when}. Look at it, then move it again.": "Quelqu'un l'a passée à {stage} {when}. Regardez-la, puis déplacez-la de nouveau.",
    "This deal was deleted meanwhile.": "Cette affaire a été supprimée entre-temps.",
    "Edit deal": "Modifier l'affaire",
    "Add a deal": "Ajouter une affaire",
    "Save deal": "Enregistrer l'affaire",
    "Contact": "Contact",
    "Left empty, the contact's company is used.": "Laissé vide, l'entreprise du contact est utilisée.",
    "Value": "Montant",
    "Value in {currency}": "Montant en {currency}",
    "“{text}” can be read two ways. Which one?": "« {text} » peut se lire de deux façons. Laquelle ?",
    "Say first which amount you mean.": "Dites d'abord de quel montant il s'agit.",
    "No, {amount}": "Non, {amount}",
    "An amount cannot be under zero.": "Un montant ne peut pas être sous zéro.",
    "Write the amount in figures, such as {example}.": "Écrivez le montant en chiffres, par exemple {example}.",
    "Show amounts in {currency}?": "Afficher les montants en {currency} ?",
    "Use {currency}": "En {currency}",
    "Another currency": "Une autre monnaie",
    "Not now": "Pas maintenant",
    "Amounts in {currency}": "Montants en {currency}",
    "Amounts without a currency": "Montants sans monnaie",
    "Change": "Changer",
    "Which currency?": "Quelle monnaie ?",
    "Euro, dollar, franc": "Euro, dollar, franc",
    "Find a currency": "Chercher une monnaie",
    "Currencies": "Monnaies",
    "No currency of that name.": "Aucune monnaie de ce nom.",
    "Amounts stay as they are, nothing is converted.": "Les montants restent tels quels, rien n'est converti.",
    "No currency": "Sans monnaie",
    "Could not keep the currency": "Impossible de garder la monnaie",
    "Could not open the deal form": "Impossible d'ouvrir le formulaire de l'affaire",
    "Follow ups": "Relances",
    "Ready to send": "Prête à envoyer",
    "{n} ready to send": "{n} prêtes à envoyer",
    "1 ready to send": "1 prête à envoyer",
    "Send": "Envoyer",
    "Follow up sent": "Relance envoyée",
    "May have left": "Peut-être partie",
    "{n} may have left": "{n} peut-être parties",
    "1 may have left": "1 peut-être partie",
    "Tried {when}": "Essai le {when}",
    "Leaving now": "En train de partir",
    "The mail service gave no clear answer. Look in your sent mail: did it leave?": "Le service de mail n'a pas répondu clairement. Regardez vos mails envoyés : est-elle partie ?",
    "It left": "Elle est partie",
    "It did not, send it again": "Non, la renvoyer",
    "Could not write that it left": "Impossible de noter qu'elle est partie",
    "The follow up was not sent": "La relance n'a pas été envoyée",
    "Failed to send": "Échec de l'envoi",
    "{n} failed": "{n} en échec",
    "Failed {when}": "Échec le {when}",
    "Being prepared": "En préparation",
    "{n} being prepared": "{n} en préparation",
    "Not ready yet: the mail connection may not be set up for this app.":
      "Pas encore prête : la connexion mail de cette application n'est peut-être pas configurée.",
    "Sent": "Envoyée",
    "{n} sent": "{n} envoyées",
    "1 sent": "1 envoyée",
    "Sent {when}": "Envoyée le {when}",
    "Discarded": "Abandonnée",
    "Discarded {when}": "Abandonnée le {when}",
    "{n} discarded": "{n} abandonnées",
    "1 discarded": "1 abandonnée",
    "To {who}": "À {who}",
    "deal {id}": "affaire {id}",
    "Drafted {when}": "Rédigée le {when}",
    "Discard": "Abandonner",
    "Could not discard the follow up": "Impossible d'abandonner la relance",
    "Could not try the follow up again": "Impossible de retenter la relance",
    "Go to deals": "Voir les affaires",
    "Could not read the settings, using {days} days and {limit} a day":
      "Impossible de lire les paramètres : {days} jours et {limit} par jour sont utilisés",
    "CRM": "CRM",
    "Last reply {when}": "Dernière réponse {when}",
    "Record": "Fiche",
    "This section could not load": "Cette section n'a pas pu se charger",
    "Add who you work with": "Ajoutez ceux avec qui vous travaillez",
    "Companies first, then their people as contacts.":
      "Les entreprises d'abord, puis leurs interlocuteurs comme contacts.",
    "Add a deal for each opportunity": "Ajoutez une affaire par opportunité",
    "Drag it from Lead to Won as it moves.": "Faites-la glisser de Prospect à Gagné au fil de son avancée.",
    "Keep notes on a contact": "Gardez des notes sur un contact",
    "Mail filed by the Inbox and calls filed by Calls land there too.":
      "Les mails classés par la Boîte de réception et les appels classés par Appels y arrivent aussi.",
    "Start your CRM": "Démarrez votre CRM",
    "Open deals with no reply for {days} days get a follow up drafted each morning. It is sent when you press Send.":
      "Chaque matin, une relance est rédigée pour les affaires ouvertes sans réponse depuis {days} jours. Elle part quand vous appuyez sur Envoyer.",
    "Nobody yet": "Personne pour l'instant",
    "and {n} more": "et {n} de plus",
    "No companies yet": "Aucune entreprise pour l'instant",
    "Add who you work with, then their people and their deals.":
      "Ajoutez ceux avec qui vous travaillez, puis leurs interlocuteurs et leurs affaires.",
    "People": "Interlocuteurs",
    "Open deals": "Affaires ouvertes",
    "Open value": "Montant en cours",
    "This company is not here": "Cette entreprise n'est pas ici",
    "Could not open the company form": "Impossible d'ouvrir le formulaire de l'entreprise",
    "Search companies": "Rechercher des entreprises",
    "No company matches “{search}”": "Aucune entreprise ne correspond à « {search} »",
    "{shown} of {all}. Search {name} in Contacts to see everybody.": "{shown} sur {all}. Cherchez {name} dans Contacts pour voir tout le monde.",
    "This contact is not here": "Ce contact n'est pas ici",
    "This deal is not here": "Cette affaire n'est pas ici",
    "Nobody at {name} yet.": "Personne chez {name} pour l'instant.",
    "No contacts yet": "Aucun contact pour l'instant",
    "Add the people you talk to. The Inbox and Calls file mail and calls on them.":
      "Ajoutez les personnes avec qui vous échangez. La Boîte de réception et Appels classent leurs mails et leurs appels sur leur fiche.",
    "No contact matches “{search}”": "Aucun contact ne correspond à « {search} »",
    "Try fewer letters.": "Essayez avec moins de lettres.",
    "None yet": "Aucune pour l'instant",
    "Contact added": "Contact ajouté",
    "Search contacts": "Rechercher des contacts",
    "Search deals": "Rechercher des affaires",
    "No deal matches “{search}”": "Aucune affaire ne correspond à « {search} »",
    "Annual plan": "Abonnement annuel",
    "open in {n} deal": "en cours sur {n} affaire",
    "open in {n} deals": "en cours sur {n} affaires",
    "No deals yet": "Aucune affaire pour l'instant",
    "No reply and no follow up sent for {days} days or more": "Sans réponse ni relance envoyée depuis {days} jours ou plus",
    ", your follow up left {when}": ", votre relance est partie {when}",
    "Add one for each opportunity and drag it from Lead to Won as it moves.":
      "Ajoutez-en une par opportunité et faites-la glisser de Prospect à Gagné au fil de son avancée.",
    "A chat is drafting a follow up. It shows in Follow ups, ready to send.":
      "Un chat rédige une relance. Elle apparaîtra dans Relances, prête à envoyer.",
    "Draft a follow up": "Rédiger une relance",
    "Follow up": "Relancer",
    "Deal added": "Affaire ajoutée",
    "Give this deal a contact to keep notes on it.":
      "Donnez un contact à cette affaire pour y garder des notes.",
    "A chat is drafting it. It shows in Follow ups, ready to send.":
      "Un chat la rédige. Elle apparaîtra dans Relances, prête à envoyer.",
    "Could not ask for a follow up": "Impossible de demander une relance",
    "Board": "Tableau",
    "Table": "Liste",
    "No follow ups yet": "Aucune relance pour l'instant",
    "When a deal has had no reply for {days} days, a follow up is drafted here the next morning.":
      "Quand une affaire reste sans réponse pendant {days} jours, une relance est rédigée ici le lendemain matin.",
    "Drafted at 08:30 after {days} days, {limit} a day at most. Change it in Settings.":
      "Rédigées à 08:30 après {days} jours, {limit} par jour au plus. Cela se change dans les Paramètres.",
    "(required)": "(obligatoire)",
    "Turn on follow ups in Settings, and open deals with no reply for {days} days get one drafted each morning. It is sent when you press Send.":
      "Activez les relances dans les Paramètres : chaque matin, une relance sera rédigée pour les affaires ouvertes sans réponse depuis {days} jours. Elle part quand vous appuyez sur Envoyer.",
    "Turn on follow ups in Settings, and a deal with no reply for {days} days gets one drafted here the next morning.":
      "Activez les relances dans les Paramètres : une affaire sans réponse depuis {days} jours en aura une rédigée ici le lendemain matin.",
    "Follow ups are drafted only when you ask on a deal. Turn on the daily ones in Settings.":
      "Les relances ne sont rédigées que sur demande, depuis une affaire. Activez les relances quotidiennes dans les Paramètres.",
    "Show beside the list": "Afficher à côté de la liste",
    "Fill the app": "Afficher sur toute l'application",
    "It may have been deleted.": "L'élément a peut-être été supprimé.",
    "Add a note: a call, a meeting, what they said":
      "Ajoutez une note : un appel, une réunion, ce qui s'est dit",
    "A mail counts as a reply from them": "Un mail compte comme une réponse de leur part",
    "Add": "Ajouter",
    "Company added": "Entreprise ajoutée",
    "Nothing with {name} yet.": "Rien avec {name} pour l'instant.",
    "Nothing planned with {name}.": "Rien de prévu avec {name}.",
    "1 person": "1 personne",
    "{n} people": "{n} personnes",
    "{n} open, {value}": "{n} en cours, {value}",
    "Add note": "Ajouter une note",
    "{shown} of {all} notes": "{shown} notes sur {all}",
    "Chat": "Discussion",
    "Meeting": "Réunion",
    "Meetings": "Réunions",
    "Calls": "Appels",
    "Work": "Travail",
    "Call summary": "Résumé d'appel",
    "Deal added: {title}": "Affaire ajoutée : {title}",
    "Deal in {stage}: {title}": "Affaire en {stage} : {title}",
    "Ticket": "Ticket",
    "Comment": "Commentaire",
    "Chat message": "Message de discussion",
    "Page": "Page",
    "A record of {app}": "Un élément de {app}",
    "All": "Tout",
    "Show": "Afficher",
    "Next": "À venir",
    "Open work": "Travail en cours",
    "Issue": "Issue",
    "Could not open it": "Impossible de l'ouvrir",
    "People you talk to": "Vos interlocuteurs",
    "Not an email or a number: {value}": "Ni un e-mail ni un numéro : {value}",
    "Other emails and numbers": "Autres e-mails et numéros",
    "One a line. Mail, chats and meetings with any of them show on the contact.": "Un par ligne. Les mails, discussions et réunions avec l'un d'eux s'affichent sur le contact.",
    "1 mail": "1 mail",
    "{n} mails": "{n} mails",
    "1 meeting": "1 réunion",
    "{n} meetings": "{n} réunions",
    "a WhatsApp chat": "une discussion WhatsApp",
    "last {when}": "dernier échange {when}",
    "on {day}": "le {day}",
    "(no subject)": "(sans objet)",
    "WhatsApp: {name}": "WhatsApp : {name}",
    "Calendar": "Calendrier",
    "WhatsApp": "WhatsApp",
    "Same name in another app: maybe one person. Add one, then join the other with Same person as.": "Même nom dans une autre application : peut-être une seule personne. Ajoutez-en une, puis rattachez l'autre avec Même personne que.",
    "Maybe {name}: their number is written without its country code.": "Peut-être {name} : son numéro est écrit sans indicatif de pays.",
    "Same name as your contact {name}.": "Même nom que votre contact {name}.",
    "Pick to add": "Cocher pour ajouter",
    "Pick {name}": "Cocher {name}",
    "Same person as": "Même personne que",
    "Not a contact": "Pas un contact",
    "1 person you talk to is not a contact yet": "1 personne avec qui vous échangez n'est pas encore un contact",
    "{n} people you talk to are not contacts yet": "{n} personnes avec qui vous échangez ne sont pas encore des contacts",
    "From your mail, WhatsApp and calendar, strongest first. Nothing is added until you press.": "D'après vos mails, WhatsApp et votre calendrier, les plus proches d'abord. Rien n'est ajouté sans votre clic.",
    "Add the {n} picked": "Ajouter les {n} cochés",
    "No app to read people from": "Aucune application où trouver des personnes",
    "Add the Inbox, Messaging or the Calendar: the people you talk to there show here.": "Ajoutez la Boîte de réception, la Messagerie ou le Calendrier : les personnes avec qui vous y échangez s'affichent ici.",
    "Everyone you talk to is a contact": "Toutes les personnes avec qui vous échangez sont des contacts",
    "The newest 500 of each are read.": "Les 500 plus récents de chaque application sont lus.",
    "New people you write, meet or chat with show here.": "Les nouvelles personnes à qui vous écrivez, que vous rencontrez ou avec qui vous discutez s'affichent ici.",
    "{name} added to your contacts": "{name} ajouté à vos contacts",
    "{name} will not be suggested again": "{name} ne sera plus suggéré",
    "{address} joins the contact you pick, with their other emails and numbers.": "{address} rejoint le contact choisi, avec ses autres e-mails et numéros.",
    "Cancel": "Annuler",
    "Join": "Rattacher",
    "{address} added to {name}": "{address} ajouté à {name}",
    "Could not join them": "Rattachement impossible",
    "Could not do it": "Action impossible",
    "Could not add them": "Impossible de les ajouter",
    "1 contact added": "1 contact ajouté",
    "{n} contacts added": "{n} contacts ajoutés",
    "Read again": "Relire",
  };

  var SAID = {
    "{name} is not connected any more. Connect it again in Settings.":
      "{name} n'est plus connecté. Reconnectez-le dans les Paramètres.",
    "no connection is picked for the {role} role yet: connect one in Connections, or pick one in the {noun}'s menu":
      "aucune connexion n'est encore choisie pour le rôle {role} : ajoutez-en une dans Connexions, ou choisissez-en une dans le menu de l'application",
    "Add note needs a contact: the record's key is missing.":
      "Ajouter une note demande un contact : la clé de la fiche manque.",
    "The note is empty: give it a text.": "La note est vide : écrivez un texte.",
    "There is no contact {id} in the CRM.": "Le contact {id} n'existe pas dans le CRM.",
    "This person is no longer in the CRM, so nothing was written.":
      "Cette personne n'est plus dans le CRM, rien n'a donc été écrit.",
    "This deal is no longer in the CRM, so nothing was written.":
      "Cette affaire n'est plus dans le CRM, rien n'a donc été écrit.",
    "This may have left. Look in your sent mail before you send it again.":
      "Ce mail est peut-être parti. Regardez vos mails envoyés avant de le renvoyer.",
    "This is leaving now.": "Ce mail est en train de partir.",
    "This was sent already.": "Ce mail est déjà envoyé.",
    "This was discarded.": "Ce mail a été abandonné.",
  };

  var french = typeof rev0 !== "undefined" && rev0.lang === "fr";

  function known(book, key) { return Object.prototype.hasOwnProperty.call(book, key); }

  function fill(text, vars) {
    return text.replace(/\{(\w+)\}/g, function (hole, key) {
      return vars && vars[key] != null ? String(vars[key]) : hole;
    });
  }

  function T(text, vars) { return fill(french && known(FR, text) ? FR[text] : text, vars); }

  // "There is no room {id}." as a pattern that reads the id back out of the sentence.
  function read(pattern, text) {
    var keys = [];
    var source = pattern.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, function (hole, key) {
      keys.push(key);
      return "([\\s\\S]+?)";
    });
    var found = keys.length && text.match(new RegExp("^" + source + "$"));
    if (!found) return null;
    var vars = {};
    keys.forEach(function (key, i) { vars[key] = said(found[i + 1]); });
    return vars;
  }

  /** A text the app did not write itself: a job's answer, the board's refusal. */
  function said(text) {
    if (!french) return text;
    if (known(SAID, text)) return SAID[text];
    if (known(FR, text)) return FR[text];
    for (var pattern in SAID) {
      var vars = read(pattern, text);
      if (vars) return fill(SAID[pattern], vars);
    }
    return text;
  }

  T.fill = fill;
  T.said = said;
  T.lang = french ? "fr" : "en";
  T.locale = french ? "fr" : undefined; // undefined: the browser's own way to write dates

  // The words index.html holds, before the app draws any of yours.
  function page(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      var node = walker.currentNode;
      var text = node.data.trim().replace(/\s+/g, " ");
      if (known(FR, text)) node.data = node.data.replace(/\S[\s\S]*\S|\S/, function () { return FR[text]; });
    }
    root.querySelectorAll("[placeholder], [aria-label], [title]").forEach(function (el) {
      ["placeholder", "aria-label", "title"].forEach(function (name) {
        var value = el.getAttribute(name);
        if (value && known(FR, value)) el.setAttribute(name, FR[value]);
      });
    });
  }
  if (french) page(document.documentElement);

  return T;
})();
