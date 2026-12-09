document.addEventListener("DOMContentLoaded", () => {
  // =========================================================
  // 1. KEIKKOJEN TÄHTIMERKINTÄ JA SUODATUS (about.html)
  // =========================================================
  const STAR_STORAGE_KEY = "pohjanpiha-starred-gigs";
  const artistList = document.getElementById("artist-list");
  const filterButtons = document.querySelectorAll("[data-gig-filter]");
  const listStatus = document.getElementById("gig-status");

  if (artistList && filterButtons.length > 0) {
    const cards = artistList.querySelectorAll(".artist-card[data-gig-id]");
    let starredIds = [];
    let currentFilter = "all";

    // Lue tallennetut tähdet turvallisesti
    try {
      const saved = JSON.parse(localStorage.getItem(STAR_STORAGE_KEY));
      if (Array.isArray(saved)) {
        starredIds = saved;
      }
    } catch {
      starredIds = [];
    }

    const saveStars = () => {
      try {
        localStorage.setItem(STAR_STORAGE_KEY, JSON.stringify(starredIds));
      } catch {
        // Ohitetaan virhe, jos selain estää localStoragen file://-tilassa
      }
    };

    const renderGigs = () => {
      let visibleCount = 0;

      for (const card of cards) {
        const gigId = card.dataset.gigId;
        const isStarred = starredIds.includes(gigId);
        const starBtn = card.querySelector(".star-btn");
        const starIcon = card.querySelector(".star-icon");
        const starText = card.querySelector(".star-text");

        card.dataset.starred = String(isStarred);

        if (starBtn) {
          starBtn.setAttribute("aria-pressed", String(isStarred));
        }
        if (starIcon) {
          starIcon.textContent = isStarred ? "★" : "☆";
        }
        if (starText) {
          starText.textContent = isStarred ? "Tähdellä merkitty" : "Merkitse tähdellä";
        }

        const shouldShow = currentFilter === "all" || isStarred;
        card.hidden = !shouldShow;

        if (shouldShow) {
          visibleCount += 1;
        }
      }

      if (listStatus) {
        if (currentFilter === "starred" && visibleCount === 0) {
          listStatus.textContent =
            "Näytetään 0 keikkaa. Et ole vielä merkinnyt yhtään keikkaa tähdellä.";
        } else {
          listStatus.textContent = `Näytetään ${visibleCount} / ${cards.length} keikkaa (tähdellä merkittyjä: ${starredIds.length}).`;
        }
      }
    };

    // Tapahtumadelegointi tähtipainikkeille
    artistList.addEventListener("click", (event) => {
      const starBtn = event.target.closest(".star-btn");
      if (!starBtn) return;

      const card = starBtn.closest(".artist-card[data-gig-id]");
      if (!card) return;

      const gigId = card.dataset.gigId;
      if (starredIds.includes(gigId)) {
        starredIds = starredIds.filter((id) => id !== gigId);
      } else {
        starredIds.push(gigId);
      }

      saveStars();
      renderGigs();
    });

    // Suodatinpainikkeet ("Kaikki" / "Vain tähdellä merkityt")
    for (const btn of filterButtons) {
      btn.addEventListener("click", () => {
        currentFilter = btn.dataset.gigFilter;
        for (const other of filterButtons) {
          other.setAttribute("aria-pressed", String(other === btn));
        }
        renderGigs();
      });
    }

    renderGigs();
  }

  // =========================================================
  // 2. KYSYMYSLOMAKE, TARKISTUKSET JA LUONNOS (contact.html)
  // =========================================================
  const DRAFT_STORAGE_KEY = "pohjanpiha-contact-draft";
  const form = document.getElementById("question-form");

  if (form) {
    // Korvataan selaimen kuplat omilla saavutettavilla virheilmoituksilla
    form.noValidate = true;

    const statusBox = document.getElementById("form-status");
    const fields = form.querySelectorAll("input, textarea, select");

    const showError = (field, message) => {
      const errorEl = document.getElementById(`${field.id}-error`);
      if (errorEl) {
        errorEl.textContent = message;
      }
      field.setAttribute("aria-invalid", "true");
    };

    const clearError = (field) => {
      const errorEl = document.getElementById(`${field.id}-error`);
      if (errorEl) {
        errorEl.textContent = "";
      }
      field.removeAttribute("aria-invalid");
    };

    const getErrorMessage = (field) => {
      const v = field.validity;
      if (v.valueMissing) {
        return "Tämä kenttä on pakollinen.";
      }
      if (v.typeMismatch && field.type === "email") {
        return "Kirjoita kelvollinen sähköpostiosoite (esim. nimi@esimerkki.fi).";
      }
      if (v.tooShort) {
        return `Kirjoita vähintään ${field.minLength} merkkiä.`;
      }
      return "Tarkista kentän arvo.";
    };

    // Palauta tallennettu luonnos sivun latautuessa
    try {
      const savedDraft = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY));
      if (savedDraft && typeof savedDraft === "object") {
        for (const [name, value] of Object.entries(savedDraft)) {
          const el = form.elements[name];
          if (el && typeof value === "string") {
            el.value = value;
          }
        }
      }
    } catch {
      // Ohitetaan virhe, jos tallennusta ei voi lukea
    }

    // Poista virhe kirjoitettaessa ja tallenna luonnos
    form.addEventListener("input", (event) => {
      const field = event.target;
      if (
        field.getAttribute("aria-invalid") === "true" &&
        field.checkValidity()
      ) {
        clearError(field);
      }

      try {
        const draftData = Object.fromEntries(new FormData(form));
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
      } catch {
        // Ohitetaan virhe
      }
    });

    // Tarkista kaikki kentät lähetettäessä
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      let firstInvalid = null;

      for (const field of fields) {
        if (field.checkValidity()) {
          clearError(field);
        } else {
          showError(field, getErrorMessage(field));
          firstInvalid ??= field;
        }
      }

      if (firstInvalid) {
        if (statusBox) {
          statusBox.className = "form-status error";
          statusBox.textContent =
            "Lomakkeessa on virheitä. Korjaa merkityt kentät ennen jatkamista.";
        }
        firstInvalid.focus();
        return;
      }

      const data = Object.fromEntries(new FormData(form));

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ohitetaan virhe
      }

      if (statusBox) {
        statusBox.className = "form-status success";
        statusBox.textContent = `Kiitos, ${data.nimi.trim()}! Kysymyksesi on valmis (aihe: ${data.aihe}). IT-kumppani yhdistää lomakkeen sähköpostiin pian.`;
      }

      form.reset();
    });
  }
});
