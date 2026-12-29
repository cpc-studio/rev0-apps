/* The app's words in the board's language (rev0.lang). The English text is the key:
   T("Sent {when}", { when: "today" }). Add the French of a new text to FR, or it stays
   English. SAID holds what a job or the board answers, read with T.said. */
var T = (function () {
  var FR = {
    "Try again": "Réessayer",
    "Cancel": "Annuler",
    "The page could not be shown": "La page n'a pas pu être affichée",
    "With {who}": "Avec {who}",
    "Could not open the call": "Impossible d'ouvrir l'appel",
    "Saved": "Enregistré",
    "Not saved": "Non enregistré",
    "One line is too long to be saved: cut it in two.": "Une ligne est trop longue pour être enregistrée : coupez-la en deux.",
    "The notes in {title} are saved now": "Les notes de {title} sont enregistrées maintenant",
    "This room is not there any more.": "Ce salon n'existe plus.",
    "Somebody else just named it “{title}”.": "Quelqu'un d'autre vient de le nommer « {title} ».",
    "Saving...": "Enregistrement...",
    "Offer to Issues": "Proposer à Issues",
    "Remove": "Retirer",
    "(no notes)": "(aucune note)",
    "Offered to Issues: {step}": "Proposé à Issues : {step}",
    "Could not offer it to Issues": "Impossible de le proposer à Issues",
    "the contact": "le contact",
    "This room has no CRM contact and no email to find one by.":
      "Ce salon n'a ni contact du CRM ni e-mail pour en trouver un.",
    "No CRM contact has the email {email}. Add them in the CRM, then file again.":
      "Aucun contact du CRM n'a l'e-mail {email}. Ajoutez la personne dans le CRM, puis classez à nouveau.",
    "Notes": "Notes",
    "Next steps": "Prochaines étapes",
    "New room": "Nouveau salon",
    "Calls": "Appels",
    "Upcoming": "À venir",
    "Recent": "Récents",
    "Intro call with Acme": "Premier appel avec Acme",
    "Name": "Nom",
    "Email": "E-mail",
    "Change": "Changer",
    "Could not search the CRM": "Impossible de chercher dans le CRM",
    "Give the room a title first.": "Donnez d'abord un titre au salon.",
    "Could not make the room": "Impossible de créer le salon",
    "Title": "Titre",
    "Starts at": "Début",
    "Make the room": "Créer le salon",
    "No time set": "Aucune heure fixée",
    "The board took too long to answer. Try again in a moment.":
      "Le tableau a mis trop de temps à répondre. Réessayez dans un instant.",
    "A daily limit of this app is spent: {why}": "Une limite quotidienne de cette application est atteinte : {why}",
    "try again tomorrow.": "réessayez demain.",
    "Something went wrong. Try again.": "Une erreur s'est produite. Réessayez.",
    "With": "Avec",
    "Search your CRM contacts": "Rechercher dans vos contacts du CRM",
    "A room with a time shows under Upcoming.": "Un salon qui a une heure s'affiche sous À venir.",
    "From the CRM": "Du CRM",
    "No contact matches. Type a name and an email instead.":
      "Aucun contact ne correspond. Écrivez plutôt un nom et un e-mail.",
    "Type during the call. It is saved as you type.":
      "Écrivez pendant l'appel. Tout est enregistré au fil de la frappe.",
    "A next step": "Une prochaine étape",
    "Add a next step": "Ajouter une prochaine étape",
    "File the notes in the CRM": "Classer les notes dans le CRM",
    "Done: {step}": "Terminé : {step}",
    "Offered": "Proposé",
    "Offered to Issues {when}": "Proposé à Issues : {when}",
    "Issues is not on this board, so there is nowhere to offer next steps yet.":
      "Issues n'est pas sur ce tableau, il n'y a donc encore nulle part où proposer les prochaines étapes.",
    "Filed in the CRM {when}": "Classé dans le CRM : {when}",
    "Filed in the CRM": "Classé dans le CRM",
    "Type some notes first, then file them": "Prenez d'abord des notes, puis classez-les",
    "Added to {name}'s notes in the CRM": "Ajouté aux notes de {name} dans le CRM",
    "The CRM is not on this board, so there is nowhere to file the notes.":
      "Le CRM n'est pas sur ce tableau, il n'y a donc nulle part où classer les notes.",
    "Rooms": "Salons",
    "Opening the room": "Ouverture du salon",
    "There is no such room": "Ce salon n'existe pas",
    "It may have been deleted. Your other rooms are one step back.":
      "Il a peut-être été supprimé. Vos autres salons sont juste derrière.",
    "See your rooms": "Voir vos salons",
    "The room could not be opened": "Le salon n'a pas pu être ouvert",
    "Ready to join?": "Prêt à rejoindre l'appel ?",
    "Nobody else is named on this room.": "Personne d'autre n'est indiqué sur ce salon.",
    "Join the call": "Rejoindre l'appel",
    "The call": "L'appel",
    "The call is open in its own window": "L'appel est ouvert dans sa propre fenêtre",
    "Open it again": "Le rouvrir",
    "The call opens in its own window, so that your camera and your microphone work. Your notes stay here.":
      "L'appel s'ouvre dans sa propre fenêtre, pour que votre caméra et votre micro fonctionnent. Vos notes restent ici.",
    "The first person to join signs in at Jitsi with Google, Facebook or GitHub.":
      "La première personne à rejoindre l'appel se connecte chez Jitsi avec Google, Facebook ou GitHub.",
    "Copy the link": "Copier le lien",
    "Copied. Whoever has this link can join.": "Copié. Toute personne qui a ce lien peut rejoindre l'appel.",
    "Whoever has this link can join.": "Toute personne qui a ce lien peut rejoindre l'appel.",
    "The link of this call": "Le lien de cet appel",
    "Close": "Fermer",
    "Write to {who}": "Écrire à {who}",
    "Here is the link for our call on {when}:": "Voici le lien pour notre appel du {when} :",
    "Here is the link for our call:": "Voici le lien pour notre appel :",
    "The Inbox is not on this board any more.": "La Boîte de réception n'est plus sur ce tableau.",
    "Rename or delete": "Renommer ou supprimer",
    "Rename": "Renommer",
    "Rename the room": "Renommer le salon",
    "Renamed: {title}": "Renommé : {title}",
    "Delete": "Supprimer",
    "Delete the room": "Supprimer le salon",
    "Deleted: {title}": "Supprimé : {title}",
    "Undo": "Annuler",
    "That did not work": "Cela n'a pas fonctionné",
    "This room was deleted": "Ce salon a été supprimé",
    "{title} is kept with its notes until {day}.": "{title} est gardé avec ses notes jusqu'au {day}.",
    "Bring it back": "Le rétablir",
    "Removed: {step}": "Retiré : {step}",
    "The last words of your notes in {title} are not saved": "Les derniers mots de vos notes dans {title} ne sont pas enregistrés",
    "Open the room": "Ouvrir le salon",
    "{n} next step": "{n} prochaine étape",
    "{n} next steps": "{n} prochaines étapes",
    "Notes not filed": "Notes non classées",
    "No time": "Sans heure",
    "No rooms yet": "Aucun salon pour l'instant",
    "Make a room for a call, or open one from a meeting in Calendar. Each keeps its call, its notes and its next steps.":
      "Créez un salon pour un appel, ou ouvrez-en un depuis une réunion dans Calendrier. Chacun garde son appel, ses notes et ses prochaines étapes.",
    "Your rooms could not load": "Vos salons n'ont pas pu se charger",
    "Starting now": "Commence maintenant",
    "Started {n} minute ago": "Commencé il y a {n} minute",
    "Started {n} minutes ago": "Commencé il y a {n} minutes",
    "Started {n} hour ago": "Commencé il y a {n} heure",
    "Started {n} hours ago": "Commencé il y a {n} heures",
    "Starts in {n} minute": "Commence dans {n} minute",
    "Starts in {n} minutes": "Commence dans {n} minutes",
    "Starts in {n} hour": "Commence dans {n} heure",
    "Starts in {n} hours": "Commence dans {n} heures",
    "Tomorrow": "Demain",
    "In {n} days": "Dans {n} jours",
    "{what}: {why}": "{what} : {why}",
  };

  var SAID = {
    "A room needs a title.": "Un salon a besoin d'un titre.",
    "Could not make a secret for the room.": "Impossible de créer un secret pour le salon.",
    "There is no contact {id} in the CRM.": "Le contact {id} n'existe pas dans le CRM.",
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
