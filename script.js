document.addEventListener("DOMContentLoaded", () => {
  const API_BASE = "https://vectorsigma.org/briefer/api/v1";
  const CUSTOMER_ID = 3; // Toimeksianto Nº 03: Pohjanpiha Festival
  const STAR_STORAGE_KEY = "pohjanpiha-starred-gigs";
  const DRAFT_STORAGE_KEY = "pohjanpiha-contact-draft";
  const REVIEWS_STORAGE_KEY = "pohjanpiha-top-reviews-only";

  // =========================================================
  // APUFUNKTIOT: URL, FETCH, 429 RETRY JA MUOTOILU
  // =========================================================
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function buildApiUrl(endpoint, params = {}) {
    const url = new URL(`${API_BASE}${endpoint}`);
    url.searchParams.set("customer", String(CUSTOMER_ID));
    url.searchParams.set("lang", "fi");

    for (const [key, value] of Object.entries(params)) {
      if (value != null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
    return url;
  }

  async function getJSON(url) {
    const res = await fetch(url);
    if (!res.ok) {
      const error = new Error(`HTTP ${res.status}`);
      error.status = res.status;
      const retryHeader = res.headers.get("Retry-After");
      const parsedRetry = Number(retryHeader);
      error.retryAfter =
        Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 3;
      throw error;
    }
    return res.json();
  }

  async function getWithRetry(url, onStatus, tries = 3) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await getJSON(url);
      } catch (error) {
        if (error.status !== 429 || attempt >= tries) {
          throw error;
        }
        const seconds = error.retryAfter;
        if (typeof onStatus === "function") {
          onStatus(
            `Palvelin on ruuhkautunut (429). Yritetään uudelleen ${seconds} s kuluttua...`,
            { error: true }
          );
        }
        await wait(seconds * 1000);
      }
    }
  }

  function formatDateFi(value) {
    if (value == null || value === "") return null;
    const str = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const date = new Date(`${str}T12:00:00`);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleDateString("fi-FI");
      }
    }
    return str;
  }

  function formatPriceFi(price) {
    if (price == null || price === "") return null;
    const num = Number(price);
    if (Number.isFinite(num)) {
      return num.toLocaleString("fi-FI", {
        style: "currency",
        currency: "EUR",
      });
    }
    return String(price);
  }

  function loadStarredIds() {
    try {
      const saved = JSON.parse(localStorage.getItem(STAR_STORAGE_KEY));
      return Array.isArray(saved) ? saved.map(String) : [];
    } catch {
      return [];
    }
  }

  function saveStarredIds(ids) {
    try {
      localStorage.setItem(STAR_STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // Ohitetaan virhe, jos tallennus on estetty
    }
  }

  // =========================================================
  // 1. ASIAKKAAN TIEDOT RAJAPINNASTA (/customer)
  // =========================================================
  const customerBox = document.getElementById("customer-info");
  const customerStatus = document.getElementById("customer-status");

  async function loadCustomerInfo() {
    if (!customerBox) return;

    const setCustomerStatus = (text, { error = false } = {}) => {
      if (!customerStatus) return;
      customerStatus.textContent = text;
      customerStatus.classList.toggle("error-text", error);
    };

    setCustomerStatus("Ladataan tapahtumatietoja...");
    customerBox.setAttribute("aria-busy", "true");

    try {
      const url = buildApiUrl("/customer");
      const data = await getWithRetry(url, setCustomerStatus);
      const customer = data?.customer ?? data;

      customerBox.replaceChildren();

      if (!customer || typeof customer !== "object") {
        setCustomerStatus("Tapahtumatietoja ei ole vielä saatavilla.");
        return;
      }

      const name = customer.name ?? customer.company ?? "Pohjanpiha Festival";
      const heading = document.createElement("h2");
      heading.textContent = String(name);
      customerBox.append(heading);

      const desc = customer.description ?? customer.tagline ?? customer.summary;
      if (desc != null && String(desc).trim() !== "") {
        const p = document.createElement("p");
        p.textContent = String(desc);
        customerBox.append(p);
      }

      const detailsList = document.createElement("ul");
      detailsList.className = "customer-details";

      const locationParts = [customer.address, customer.town ?? customer.city]
        .filter((part) => part != null && String(part).trim() !== "")
        .map(String);

      if (locationParts.length > 0) {
        const li = document.createElement("li");
        li.textContent = `Paikka: ${locationParts.join(", ")}`;
        detailsList.append(li);
      }

      if (Array.isArray(customer.hours) && customer.hours.length > 0) {
        for (const row of customer.hours) {
          if (!row || typeof row !== "object") continue;
          const days = row.days ?? row.day ?? "";
          const open = row.open ?? "";
          const close = row.close ?? "";
          const timeText = open && close ? `${open}–${close}` : open || close;
          const line = [days, timeText].filter(Boolean).join(": ");
          if (line) {
            const li = document.createElement("li");
            li.textContent = line;
            detailsList.append(li);
          }
        }
      } else if (
        customer.hours != null &&
        typeof customer.hours === "string" &&
        customer.hours.trim() !== ""
      ) {
        const li = document.createElement("li");
        li.textContent = `Aukioloajat: ${customer.hours}`;
        detailsList.append(li);
      }

      const contact = customer.contact;
      if (contact && typeof contact === "object") {
        const contactParts = [contact.name, contact.role, contact.email, contact.phone]
          .filter((v) => v != null && String(v).trim() !== "")
          .map(String);
        if (contactParts.length > 0) {
          const li = document.createElement("li");
          li.textContent = `Yhteyshenkilö: ${contactParts.join(" • ")}`;
          detailsList.append(li);
        }
      } else if (customer.phone != null || customer.email != null) {
        const contactParts = [customer.phone, customer.email]
          .filter((v) => v != null && String(v).trim() !== "")
          .map(String);
        if (contactParts.length > 0) {
          const li = document.createElement("li");
          li.textContent = `Yhteystiedot: ${contactParts.join(" | ")}`;
          detailsList.append(li);
        }
      }

      if (detailsList.children.length > 0) {
        customerBox.append(detailsList);
      }

      setCustomerStatus("");
    } catch (error) {
      if (error.status === 429) {
        setCustomerStatus(
          "Palvelin on juuri nyt ruuhkautunut. Päivitä sivu hetken kuluttua.",
          { error: true }
        );
      } else {
        setCustomerStatus(
          "Tapahtumatietoja ei voitu ladata juuri nyt. Tarkista yhteys ja yritä uudelleen.",
          { error: true }
        );
      }
    } finally {
      customerBox.removeAttribute("aria-busy");
    }
  }

  loadCustomerInfo();

  // =========================================================
  // 2. ASIAKKAIDEN ARVOSTELUT ETUSIVULLE (/reviews)
  // =========================================================
  const reviewsSection = document.getElementById("reviews");
  const reviewsList = document.getElementById("reviews-list");
  const reviewsStatus = document.getElementById("reviews-status");
  const topReviewsCheckbox = document.getElementById("top-reviews-only");

  if (reviewsSection && reviewsList && topReviewsCheckbox) {
    const setReviewsStatus = (text, { error = false } = {}) => {
      if (!reviewsStatus) return;
      reviewsStatus.textContent = text;
      reviewsStatus.classList.toggle("error-text", error);
    };

    const loadTopOnlyPreference = () => {
      try {
        return localStorage.getItem(REVIEWS_STORAGE_KEY) === "true";
      } catch {
        return false;
      }
    };

    const saveTopOnlyPreference = (checked) => {
      try {
        localStorage.setItem(REVIEWS_STORAGE_KEY, String(checked));
      } catch {
        // Ohitetaan virhe, jos tallennus on estetty
      }
    };

    const applyReviewFilter = () => {
      const onlyTop = topReviewsCheckbox.checked;
      const cards = reviewsList.querySelectorAll("[data-id][data-rating]");
      let visibleCount = 0;

      for (const card of cards) {
        const rating = Number(card.dataset.rating);
        const matches = !onlyTop || (Number.isFinite(rating) && rating >= 4);
        card.hidden = !matches;
        if (matches) {
          visibleCount += 1;
        }
      }

      if (cards.length > 0) {
        setReviewsStatus(
          onlyTop
            ? `Näytetään ${visibleCount} / ${cards.length} arvostelua (4–5 tähteä).`
            : `Näytetään kaikki ${cards.length} arvostelua.`
        );
      }
    };

    const renderStars = (ratingValue) => {
      const num = Number(ratingValue);
      if (!Number.isFinite(num)) return "";
      const clamped = Math.max(0, Math.min(5, Math.round(num)));
      return "★".repeat(clamped) + "☆".repeat(5 - clamped);
    };

    const createReviewCard = (review) => {
      const article = document.createElement("article");
      article.className = "review-card";
      article.dataset.id = review.id == null ? "" : String(review.id);
      article.dataset.rating = review.rating == null ? "" : String(review.rating);

      const topRow = document.createElement("div");
      topRow.className = "review-top";

      const authorEl = document.createElement("strong");
      authorEl.className = "review-author";
      authorEl.textContent =
        review.name == null || String(review.name).trim() === ""
          ? "Anonyymi"
          : String(review.name);

      const starsEl = document.createElement("span");
      starsEl.className = "review-stars";
      const ratingNum = Number(review.rating);
      if (Number.isFinite(ratingNum)) {
        starsEl.setAttribute("aria-label", `${ratingNum} / 5 tähteä`);
      }
      starsEl.textContent = renderStars(review.rating);

      topRow.append(authorEl, starsEl);

      const textEl = document.createElement("p");
      textEl.className = "review-text";
      textEl.textContent = review.text == null ? "" : String(review.text);

      article.append(topRow, textEl);
      return article;
    };

    topReviewsCheckbox.checked = loadTopOnlyPreference();

    topReviewsCheckbox.addEventListener("change", () => {
      saveTopOnlyPreference(topReviewsCheckbox.checked);
      applyReviewFilter();
    });

    async function loadReviews() {
      setReviewsStatus("Ladataan kävijöiden arvosteluja...");
      reviewsList.setAttribute("aria-busy", "true");

      try {
        const url = buildApiUrl("/reviews");
        const data = await getWithRetry(url, setReviewsStatus);
        const items = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.reviews)
              ? data.reviews
              : [];

        reviewsList.replaceChildren();

        if (items.length === 0) {
          setReviewsStatus("Ei vielä julkaistuja arvosteluja.");
          return;
        }

        for (const review of items) {
          reviewsList.append(createReviewCard(review));
        }

        applyReviewFilter();
      } catch {
        setReviewsStatus(
          "Arvosteluja ei voitu ladata juuri nyt. Muu sivusto toimii normaalisti.",
          { error: true }
        );
      } finally {
        reviewsList.removeAttribute("aria-busy");
      }
    }

    loadReviews();
  }

  // =========================================================
  // 3. ESIINTYJÄT / OHJELMA RAJAPINNASTA (/items) + TÄHDET
  // =========================================================
  const artistList = document.getElementById("artist-list");
  const filterButtons = document.querySelectorAll("[data-gig-filter]");
  const searchInput = document.getElementById("gig-search");
  const listStatus = document.getElementById("gig-status");
  const loadMoreBtn = document.getElementById("load-more-btn");

  if (artistList) {
    let allItems = [];
    let nextCursor = null;
    let totalCount = null;
    let starredIds = loadStarredIds();
    let currentFilter = "all";
    let searchQuery = "";
    let isLoading = false;

    const setListStatus = (text, { error = false } = {}) => {
      if (!listStatus) return;
      listStatus.textContent = text;
      listStatus.classList.toggle("error-text", error);
    };

    const getItemId = (item, fallbackIndex) =>
      String(item.id ?? item.slug ?? item.name ?? item.title ?? `item-${fallbackIndex}`);

    const buildBadgeText = (item) => {
      const parts = [];
      const dayText = formatDateFi(item.day ?? item.date ?? item.paiva);
      if (dayText) parts.push(dayText);

      const stage = item.stage ?? item.lava ?? item.location ?? item.venue;
      if (stage != null && String(stage).trim() !== "") {
        parts.push(String(stage).trim());
      }

      const start = item.start_time ?? item.startTime;
      const end = item.end_time ?? item.endTime;
      const rawTime = item.time ?? item.aika ?? item.slot;
      if (start != null && end != null) {
        parts.push(`klo ${start}–${end}`);
      } else if (start != null) {
        parts.push(`klo ${start}`);
      } else if (rawTime != null && String(rawTime).trim() !== "") {
        parts.push(String(rawTime).trim());
      }

      return parts.join(" • ");
    };

    const createItemCard = (item, index) => {
      const gigId = getItemId(item, index);
      const isStarred = starredIds.includes(gigId);
      const titleText = String(item.name ?? item.title ?? "Esiintyjä");

      const section = document.createElement("section");
      section.className = "artist-card";
      section.dataset.gigId = gigId;

      const imageUrl = item.image ?? item.image_url;
      if (typeof imageUrl === "string" && imageUrl.trim() !== "") {
        const img = document.createElement("img");
        img.src = imageUrl.trim();
        img.alt = titleText;
        img.width = 200;
        img.height = 200;
        img.decoding = "async";
        if (index >= 2) {
          img.loading = "lazy";
        }
        img.addEventListener("error", () => {
          img.remove();
          section.classList.add("no-image");
        });
        section.append(img);
      } else {
        section.classList.add("no-image");
      }

      const info = document.createElement("div");
      info.className = "artist-info";

      const header = document.createElement("div");
      header.className = "artist-header";

      const badgeText = buildBadgeText(item);
      if (badgeText) {
        const badge = document.createElement("span");
        badge.className = "stage-badge";
        badge.textContent = badgeText;
        header.append(badge);
      }

      const starBtn = document.createElement("button");
      starBtn.type = "button";
      starBtn.className = "star-btn";
      starBtn.setAttribute("aria-pressed", String(isStarred));

      const starIcon = document.createElement("span");
      starIcon.className = "star-icon";
      starIcon.setAttribute("aria-hidden", "true");
      starIcon.textContent = isStarred ? "★" : "☆";

      const starText = document.createElement("span");
      starText.className = "star-text";
      starText.textContent = isStarred ? "Tähdellä merkitty" : "Merkitse tähdellä";

      starBtn.append(starIcon, starText);
      header.append(starBtn);
      info.append(header);

      const h2 = document.createElement("h2");
      h2.textContent = titleText;
      info.append(h2);

      const desc = item.description ?? item.summary ?? item.bio;
      if (desc != null && String(desc).trim() !== "") {
        const p = document.createElement("p");
        p.textContent = String(desc);
        info.append(p);
      }

      const tagsSource = item.tags ?? item.genres ?? item.traits ?? item.diets;
      if (Array.isArray(tagsSource)) {
        const cleanTags = tagsSource
          .filter((t) => t != null && String(t).trim() !== "")
          .map(String);
        if (cleanTags.length > 0) {
          const tagP = document.createElement("p");
          tagP.className = "field-hint";
          tagP.textContent = cleanTags.join(", ");
          info.append(tagP);
        }
      } else if (item.genre != null && String(item.genre).trim() !== "") {
        const genreP = document.createElement("p");
        genreP.className = "field-hint";
        genreP.textContent = String(item.genre);
        info.append(genreP);
      }

      const priceText = formatPriceFi(item.price);
      if (priceText) {
        const priceP = document.createElement("p");
        priceP.className = "item-price";
        priceP.textContent = priceText;
        info.append(priceP);
      }

      section.append(info);
      return section;
    };

    const renderFilteredItems = () => {
      artistList.replaceChildren();

      if (allItems.length === 0) {
        setListStatus("Esiintyjiä ei ole vielä julkaistu.");
        return;
      }

      // Siivoa vanhat E3-vaiheen tunnisteet, kun kaikki sivut on ladattu
      if (!nextCursor) {
        const validIds = new Set(
          allItems.map((item, index) => getItemId(item, index))
        );
        const cleaned = starredIds.filter((id) => validIds.has(id));
        if (cleaned.length !== starredIds.length) {
          starredIds = cleaned;
          saveStarredIds(starredIds);
        }
      }

      const matchingStarredCount = allItems.filter((item, index) =>
        starredIds.includes(getItemId(item, index))
      ).length;

      const normalizedQuery = searchQuery.trim().toLocaleLowerCase("fi");
      let visibleCount = 0;

      allItems.forEach((item, index) => {
        const gigId = getItemId(item, index);
        const isStarred = starredIds.includes(gigId);

        if (currentFilter === "starred" && !isStarred) {
          return;
        }

        if (normalizedQuery !== "") {
          const haystack = [
            item.name,
            item.title,
            item.description,
            item.stage,
            item.lava,
            item.genre,
            item.day,
          ]
            .filter((v) => v != null)
            .join(" ")
            .toLocaleLowerCase("fi");

          if (!haystack.includes(normalizedQuery)) {
            return;
          }
        }

        const card = createItemCard(item, index);
        artistList.append(card);
        visibleCount += 1;
      });

      const totalAvailable = totalCount ?? allItems.length;
      if (visibleCount === 0) {
        if (currentFilter === "starred") {
          setListStatus(
            "Näytetään 0 keikkaa. Et ole vielä merkinnyt yhtään keikkaa tähdellä."
          );
        } else {
          setListStatus(
            `Hakusanalla "${searchQuery.trim()}" ei löytynyt yhtään keikkaa.`
          );
        }
      } else {
        setListStatus(
          `Näytetään ${visibleCount} / ${totalAvailable} keikkaa (tähdellä merkittyjä: ${matchingStarredCount}).`
        );
      }
    };

    const updateLoadMoreButton = () => {
      if (!loadMoreBtn) return;
      loadMoreBtn.hidden = !nextCursor;
      loadMoreBtn.disabled = isLoading;
    };

    const fetchItemsPage = async (cursor = null) => {
      if (isLoading) return;
      isLoading = true;
      updateLoadMoreButton();

      setListStatus(
        cursor ? "Ladataan lisää esiintyjiä..." : "Ladataan esiintyjiä..."
      );
      artistList.setAttribute("aria-busy", "true");

      try {
        const url = buildApiUrl("/items", cursor ? { cursor } : {});
        const page = await getWithRetry(url, setListStatus);

        const incomingItems = Array.isArray(page)
          ? page
          : Array.isArray(page?.items)
            ? page.items
            : [];

        if (cursor) {
          allItems = allItems.concat(incomingItems);
        } else {
          allItems = incomingItems;
        }

        if (typeof page?.total === "number") {
          totalCount = page.total;
        }

        nextCursor =
          page && typeof page.next === "string" && page.next.length > 0
            ? page.next
            : null;

        renderFilteredItems();
      } catch (error) {
        if (error.status === 429) {
          setListStatus(
            "Palvelin on juuri nyt ruuhkautunut (429). Yritä päivittää sivu hetken kuluttua.",
            { error: true }
          );
        } else {
          setListStatus(
            "Esiintyjälistaa ei voitu ladata. Tarkista verkkoyhteys ja yritä päivittää sivu.",
            { error: true }
          );
        }
      } finally {
        isLoading = false;
        artistList.removeAttribute("aria-busy");
        updateLoadMoreButton();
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

      saveStarredIds(starredIds);
      renderFilteredItems();
    });

    // Suodatinpainikkeet (lataa tarvittaessa loput sivut ennen tähtisuodatusta)
    for (const btn of filterButtons) {
      btn.addEventListener("click", async () => {
        currentFilter = btn.dataset.gigFilter ?? "all";
        for (const other of filterButtons) {
          other.setAttribute("aria-pressed", String(other === btn));
        }
        if (currentFilter === "starred" && nextCursor) {
          while (nextCursor) {
            const prevCursor = nextCursor;
            await fetchItemsPage(nextCursor);
            if (nextCursor === prevCursor) break;
          }
        }
        renderFilteredItems();
      });
    }

    // Hakukenttä
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value;
        renderFilteredItems();
      });
    }

    // Näytä lisää -sivutus
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", () => {
        if (nextCursor) {
          fetchItemsPage(nextCursor);
        }
      });
    }

    fetchItemsPage();
  }

  // =========================================================
  // 4. KYSYMYSLOMAKE, TARKISTUKSET JA LUONNOS (contact.html)
  // =========================================================
  const form = document.getElementById("question-form");

  if (form) {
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
      // Ohitetaan virhe
    }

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
