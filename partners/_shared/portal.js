(() => {
  const configNode = document.getElementById("partner-config");
  const toast = document.getElementById("toast");
  const currency = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });
  const staffMode = new URLSearchParams(window.location.search).get("staff") === "1";
  const apiBaseUrl = "http://localhost:3000/api";
  let toastTimer;
  let config;
  let state = { partner: null, services: [], bookings: [] };
  let adminAuthorized = false;
  let selectedServiceId = null;
  let customerAuthMode = "login";

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 3200);
  }

  async function apiRequest(path, options = {}) {
    const headers = { "content-type": "application/json" };
    if (options.token) headers.authorization = "Bearer " + options.token;
    else if (sessionStorage.getItem("suluAccessToken")) {
      headers.authorization = "Bearer " + sessionStorage.getItem("suluAccessToken");
    }

    let response;
    try {
      response = await fetch(apiBaseUrl + path, {
        method: options.method || "GET",
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
      });
    } catch {
      throw new Error("SBH could not reach its business service. Check that the backend is running.");
    }

    let result = null;
    if (response.status !== 204) {
      try {
        result = await response.json();
      } catch {
        throw new Error("The SBH service returned an invalid response.");
      }
    }
    if (!response.ok) {
      const error = new Error(Array.isArray(result?.message)
        ? result.message.join(", ")
        : result?.message || "The request could not be completed.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function createEmpty(message) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = message;
    return empty;
  }

  function formatPrice(price) {
    return "PHP " + currency.format(price);
  }

  function renderHeader() {
    const partner = state.partner;
    document.title = partner.name + " · Partner portal";
    document.getElementById("partner-name").textContent = partner.name;
    document.getElementById("partner-category").textContent = partner.category + " · " + partner.location;
    document.getElementById("customer-category").textContent = partner.category;
    document.getElementById("customer-heading").textContent = "Book with " + partner.name;
    document.getElementById("customer-intro").textContent = partner.description;
    document.querySelectorAll(".preview-note, .role-pill").forEach((item) => {
      if (item.classList.contains("preview-note")) item.textContent = "Live catalog · Requests go to this partner's SBH workspace.";
      else if (!staffMode) item.textContent = "Live partner services";
    });
  }

  function renderStats(targetId, isAdmin) {
    const target = document.getElementById(targetId);
    const pending = state.bookings.filter((booking) => booking.status === "pending").length;
    const entries = [
      ["Services listed", state.services.length],
      [isAdmin ? "Booking requests" : "My booking requests", state.bookings.length],
      [isAdmin ? "Needs attention" : "Pending requests", pending]
    ];
    target.replaceChildren();
    for (const [label, value] of entries) {
      const card = document.createElement("article");
      card.className = "stat";
      const caption = document.createElement("span");
      caption.textContent = label;
      const amount = document.createElement("strong");
      amount.textContent = value;
      card.append(caption, amount);
      target.append(card);
    }
  }

  function renderServices() {
    const container = document.getElementById("service-list");
    container.replaceChildren();
    if (!state.services.length) {
      container.append(createEmpty("This partner has not published any services yet."));
      return;
    }
    for (const service of state.services) {
      const card = document.createElement("article");
      card.className = "service-card";
      const icon = document.createElement("span");
      icon.className = "service-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = config.icon || "✦";
      const name = document.createElement("h3");
      name.textContent = service.name;
      const details = document.createElement("p");
      details.textContent = service.details;
      const bottom = document.createElement("div");
      bottom.className = "service-bottom";
      const price = document.createElement("span");
      price.className = "price";
      price.textContent = formatPrice(service.price) + " ";
      const unit = document.createElement("small");
      unit.textContent = "/ " + service.unit;
      price.append(unit);
      const button = document.createElement("button");
      button.className = "book-button";
      button.type = "button";
      button.dataset.bookService = service.id;
      button.textContent = "Request booking";
      bottom.append(price, button);
      card.append(icon, name, details, bottom);
      container.append(card);
    }
  }

  function createBookingRow(booking, isAdmin) {
    const row = document.createElement("article");
    row.className = "booking-row";
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = booking.serviceName;
    const reference = document.createElement("small");
    reference.textContent = "Reference · " + booking.id.slice(0, 8).toUpperCase();
    details.append(name, reference);
    if (isAdmin) {
      const customer = document.createElement("small");
      customer.textContent = booking.customerEmail;
      details.append(customer);
    }
    const date = document.createElement("span");
    date.className = "booking-date";
    const requestedFor = booking.requestedFor
      ? new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(booking.requestedFor))
      : "Date to be arranged";
    date.textContent = requestedFor;
    const status = document.createElement("span");
    status.className = "booking-status " + booking.status;
    status.textContent = booking.status.charAt(0).toUpperCase() + booking.status.slice(1);
    row.append(details, date, status);
    if (isAdmin && booking.status !== "completed" && booking.status !== "cancelled") {
      const button = document.createElement("button");
      button.className = "status-button";
      button.type = "button";
      button.dataset.advanceBooking = booking.id;
      button.dataset.bookingStatus = booking.status === "pending" ? "confirmed" : "completed";
      button.textContent = booking.status === "pending" ? "Confirm" : "Complete";
      row.append(button);
    }
    return row;
  }

  function renderBookings(targetId, isAdmin) {
    const container = document.getElementById(targetId);
    container.replaceChildren();
    if (!state.bookings.length) {
      container.append(createEmpty(isAdmin
        ? "Customer booking requests for this partner will appear here."
        : "Your booking requests with this partner will appear here."));
      return;
    }
    [...state.bookings].forEach((booking) => container.append(createBookingRow(booking, isAdmin)));
  }

  function renderCatalog() {
    const container = document.getElementById("service-catalog");
    container.replaceChildren();
    if (!state.services.length) {
      container.append(createEmpty("Add a service to begin."));
      return;
    }
    for (const service of state.services) {
      const row = document.createElement("div");
      row.className = "catalog-row";
      const info = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = service.name;
      const unit = document.createElement("small");
      unit.textContent = "Price per " + service.unit;
      info.append(name, unit);
      const price = document.createElement("span");
      price.className = "catalog-price";
      price.textContent = formatPrice(service.price);
      const remove = document.createElement("button");
      remove.className = "remove-button";
      remove.type = "button";
      remove.dataset.removeService = service.id;
      remove.textContent = "Remove";
      row.append(info, price, remove);
      container.append(row);
    }
  }

  function render() {
    if (staffMode) {
      if (!adminAuthorized) return;
      renderStats("admin-stats", true);
      renderBookings("admin-bookings", true);
      renderCatalog();
      document.getElementById("view-label").textContent = "Partner admin";
      return;
    }
    renderStats("customer-stats", false);
    renderServices();
    renderBookings("customer-bookings", false);
    document.getElementById("view-label").textContent = "Customer dashboard";
  }

  async function loadServices() {
    const result = await apiRequest("/partners/" + encodeURIComponent(config.slug) + "/services");
    if (!Array.isArray(result)) throw new Error("The partner services response was not in the expected format.");
    state.services = result;
  }

  async function loadCustomerBookings() {
    const token = sessionStorage.getItem("suluAccessToken");
    if (!token) {
      state.bookings = [];
      render();
      return;
    }
    try {
      const result = await apiRequest("/partners/my-bookings?partnerId=" + encodeURIComponent(config.slug));
      if (!Array.isArray(result)) throw new Error("The booking response was not in the expected format.");
      state.bookings = result;
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        sessionStorage.removeItem("suluAccessToken");
        sessionStorage.removeItem("suluUserEmail");
      } else {
        throw error;
      }
    }
    render();
  }

  async function loadPartnerBookings(token) {
    const result = await apiRequest(
      "/partners/" + encodeURIComponent(config.slug) + "/bookings",
      token ? { token } : {}
    );
    if (!Array.isArray(result)) throw new Error("The partner bookings response was not in the expected format.");
    state.bookings = result;
  }

  async function refreshPartnerDashboard(token) {
    await Promise.all([loadServices(), loadPartnerBookings(token)]);
    render();
  }

  async function verifyPartnerAdmin(token) {
    const result = await apiRequest(
      "/auth/partners/" + encodeURIComponent(config.slug) + "/admin-access",
      { token }
    );
    if (result.partnerId !== config.slug || result.role !== "partner_admin") {
      throw new Error("This account is not authorized for this partner.");
    }
    return result;
  }

  function showAdminLoginError(message) {
    const error = document.getElementById("admin-login-error");
    error.textContent = message;
    error.classList.remove("hidden");
  }

  async function enterAdmin(user, token) {
    await Promise.all([
      loadServices(),
      loadPartnerBookings(token)
    ]);
    adminAuthorized = true;
    document.getElementById("admin-login").classList.add("hidden");
    document.getElementById("admin-view").classList.remove("hidden");
    document.getElementById("view-label").textContent = "Partner admin";
    document.querySelector(".role-pill").textContent = user.email;
    render();
  }

  async function initializeStaffAccess() {
    document.getElementById("customer-view").classList.add("hidden");
    document.getElementById("admin-login").classList.remove("hidden");
    document.getElementById("view-label").textContent = "Staff sign in";
    document.querySelector(".role-pill").textContent = "Staff sign-in required";
    document.querySelector(".nav").classList.add("hidden");
    document.querySelector(".side-bottom").classList.add("hidden");

    const tokenKey = "suluPartnerAdminToken:" + config.slug;
    document.getElementById("admin-login-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = document.getElementById("admin-login-submit");
      const error = document.getElementById("admin-login-error");
      const formData = new FormData(form);
      error.classList.add("hidden");
      submit.disabled = true;
      try {
        const login = await apiRequest("/auth/login", {
          method: "POST",
          body: { email: formData.get("email"), password: formData.get("password") }
        });
        if (typeof login.accessToken !== "string" || !login.accessToken) {
          throw new Error("Sign-in response did not include a valid access token.");
        }
        const user = await verifyPartnerAdmin(login.accessToken);
        await enterAdmin(user, login.accessToken);
        sessionStorage.setItem(tokenKey, login.accessToken);
        sessionStorage.setItem("suluAccessToken", login.accessToken);
        form.reset();
      } catch (requestError) {
        showAdminLoginError(requestError instanceof Error
          ? requestError.message
          : "Sign-in failed or this account is not authorized.");
      } finally {
        submit.disabled = false;
      }
    });

    const savedToken = sessionStorage.getItem(tokenKey);
    if (savedToken) {
      try {
        const user = await verifyPartnerAdmin(savedToken);
        await enterAdmin(user, savedToken);
        sessionStorage.setItem("suluAccessToken", savedToken);
      } catch (error) {
        sessionStorage.removeItem(tokenKey);
        showAdminLoginError(error instanceof Error ? error.message : "This account cannot administer this partner.");
      }
    }
  }

  function addCustomerAuthPanel() {
    const panel = document.createElement("section");
    panel.id = "customer-auth";
    panel.className = "auth-card hidden";
    panel.innerHTML = `
      <p class="eyebrow">Sulu Booking Hub account</p>
      <h2 id="customer-auth-title">Sign in to request a booking</h2>
      <p class="intro" id="customer-auth-description">Use your customer account to send this request to the partner.</p>
      <form class="auth-form" id="customer-auth-form">
        <label for="customer-auth-email">Email address<input id="customer-auth-email" name="email" type="email" autocomplete="username" maxlength="254" required></label>
        <label for="customer-auth-password">Password<input id="customer-auth-password" name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
        <p class="auth-error hidden" id="customer-auth-error" role="alert"></p>
        <button class="gold-button" id="customer-auth-submit" type="submit">Sign in</button>
        <button class="switch-button" id="customer-auth-toggle" type="button">Create a customer account</button>
      </form>`;
    document.getElementById("customer-view").prepend(panel);
    document.getElementById("customer-auth-toggle").addEventListener("click", () => {
      customerAuthMode = customerAuthMode === "login" ? "register" : "login";
      const isRegister = customerAuthMode === "register";
      document.getElementById("customer-auth-title").textContent = isRegister ? "Create a customer account" : "Sign in to request a booking";
      document.getElementById("customer-auth-description").textContent = isRegister
        ? "Register with your Sulu Booking Hub account to submit the booking request."
        : "Use your customer account to send this request to the partner.";
      document.getElementById("customer-auth-password").minLength = isRegister ? 12 : 1;
      document.getElementById("customer-auth-password").autocomplete = isRegister ? "new-password" : "current-password";
      document.getElementById("customer-auth-submit").textContent = isRegister ? "Create account" : "Sign in";
      document.getElementById("customer-auth-toggle").textContent = isRegister ? "I already have an account" : "Create a customer account";
    });
    document.getElementById("customer-auth-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = document.getElementById("customer-auth-submit");
      const error = document.getElementById("customer-auth-error");
      const formData = new FormData(form);
      error.classList.add("hidden");
      submit.disabled = true;
      try {
        const login = await apiRequest("/auth/" + customerAuthMode, {
          method: "POST",
          body: { email: formData.get("email"), password: formData.get("password") }
        });
        if (typeof login.accessToken !== "string" || login.user?.role !== "customer") {
          throw new Error("Only customer accounts can submit partner bookings.");
        }
        sessionStorage.setItem("suluAccessToken", login.accessToken);
        sessionStorage.setItem("suluUserEmail", login.user.email);
        await loadCustomerBookings();
        panel.classList.add("hidden");
        form.reset();
        if (selectedServiceId) {
          const serviceId = selectedServiceId;
          selectedServiceId = null;
          await submitBooking(serviceId);
        } else {
          showToast("Signed in successfully.");
        }
      } catch (requestError) {
        sessionStorage.removeItem("suluAccessToken");
        sessionStorage.removeItem("suluUserEmail");
        error.textContent = requestError instanceof Error ? requestError.message : "Sign-in failed.";
        error.classList.remove("hidden");
      } finally {
        submit.disabled = false;
      }
    });
    return panel;
  }

  async function submitBooking(serviceId) {
    const token = sessionStorage.getItem("suluAccessToken");
    if (!token) {
      selectedServiceId = serviceId;
      document.getElementById("customer-auth").classList.remove("hidden");
      document.getElementById("customer-auth-email").focus();
      showToast("Sign in or create a customer account before requesting a booking.");
      return;
    }
    const date = document.getElementById("requested-date").value;
    const partySize = Number(document.getElementById("requested-party-size").value);
    const customerNote = document.getElementById("booking-note").value.trim();
    try {
      await apiRequest("/partners/" + encodeURIComponent(config.slug) + "/bookings", {
        method: "POST",
        body: {
          serviceId,
          ...(date ? { requestedFor: date } : {}),
          partySize,
          ...(customerNote ? { customerNote } : {})
        }
      });
      document.getElementById("booking-note").value = "";
      await loadCustomerBookings();
      showToast("Booking request sent to " + state.partner.name + ".");
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        sessionStorage.removeItem("suluAccessToken");
        sessionStorage.removeItem("suluUserEmail");
        selectedServiceId = serviceId;
        document.getElementById("customer-auth").classList.remove("hidden");
      }
      showToast(error.message || "Unable to submit the booking request.");
    }
  }

  document.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest("button");
    if (!target) return;
    if (target.id === "partner-admin-logout") {
      const partnerTokenKey = "suluPartnerAdminToken:" + config.slug;
      const partnerToken = sessionStorage.getItem(partnerTokenKey);
      sessionStorage.removeItem(partnerTokenKey);
      if (sessionStorage.getItem("suluAccessToken") === partnerToken) {
        sessionStorage.removeItem("suluAccessToken");
      }
      adminAuthorized = false;
      document.getElementById("admin-view").classList.add("hidden");
      document.getElementById("admin-login").classList.remove("hidden");
      document.getElementById("view-label").textContent = "Staff sign in";
      document.querySelector(".role-pill").textContent = "Staff sign-in required";
      document.getElementById("admin-email").focus();
      return;
    }
    if (target.dataset.bookService && !staffMode) {
      target.disabled = true;
      try {
        await submitBooking(target.dataset.bookService);
      } finally {
        target.disabled = false;
      }
      return;
    }
    if (target.dataset.advanceBooking && staffMode && adminAuthorized) {
      target.disabled = true;
      try {
        await apiRequest(
          "/partners/" + encodeURIComponent(config.slug) + "/bookings/" + encodeURIComponent(target.dataset.advanceBooking),
          { method: "PATCH", body: { status: target.dataset.bookingStatus } }
        );
        await refreshPartnerDashboard();
        showToast("Booking status updated.");
      } catch (error) {
        showToast(error.message || "Unable to update the booking.");
      } finally {
        target.disabled = false;
      }
      return;
    }
    if (target.dataset.removeService && staffMode && adminAuthorized) {
      target.disabled = true;
      try {
        await apiRequest(
          "/partners/" + encodeURIComponent(config.slug) + "/services/" + encodeURIComponent(target.dataset.removeService),
          { method: "DELETE" }
        );
        await refreshPartnerDashboard();
        showToast("Service removed from the live catalog.");
      } catch (error) {
        showToast(error.message || "Unable to remove the service.");
      } finally {
        target.disabled = false;
      }
    }
  });

  document.getElementById("service-form").addEventListener("submit", async (event) => {
    if (!staffMode || !adminAuthorized) return;
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    const price = Number(data.get("price"));
    const unit = String(data.get("unit") || "").trim();
    if (!name || !unit || !Number.isInteger(price) || price <= 0) {
      showToast("Enter a service name, a price in whole PHP, and a price unit.");
      return;
    }
    try {
      await apiRequest("/partners/" + encodeURIComponent(config.slug) + "/services", {
        method: "POST",
        body: {
          name,
          price,
          unit,
          details: "Provided by " + state.partner.name + "."
        }
      });
      form.reset();
      await refreshPartnerDashboard();
      showToast("Service published to the live partner catalog.");
    } catch (error) {
      showToast(error.message || "Unable to publish this service.");
    }
  });

  async function initialize() {
    try {
      config = JSON.parse(configNode.textContent);
      const slug = new URLSearchParams(window.location.search).get("slug") || config.slug;
      if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(slug)) {
        throw new Error("A valid partner slug is required.");
      }
      config.slug = slug;
      state.partner = await apiRequest("/partners/" + encodeURIComponent(slug));
      await loadServices();
      renderHeader();
      if (staffMode) {
        await initializeStaffAccess();
      } else {
        addCustomerAuthPanel();
        const dateInput = document.createElement("label");
        dateInput.className = "booking-date-field";
        dateInput.htmlFor = "requested-date";
        dateInput.textContent = "Requested date (optional)";
        const date = document.createElement("input");
        date.id = "requested-date";
        date.type = "date";
        date.min = new Date().toISOString().slice(0, 10);
        dateInput.append(date);
        const partyLabel = document.createElement("label");
        partyLabel.className = "booking-date-field";
        partyLabel.htmlFor = "requested-party-size";
        partyLabel.textContent = "People";
        const party = document.createElement("input");
        party.id = "requested-party-size";
        party.type = "number";
        party.min = "1";
        party.max = "12";
        party.value = "1";
        partyLabel.append(party);
        const noteLabel = document.createElement("label");
        noteLabel.className = "booking-date-field";
        noteLabel.htmlFor = "booking-note";
        noteLabel.textContent = "Message to partner (optional)";
        const note = document.createElement("textarea");
        note.id = "booking-note";
        note.maxLength = 500;
        noteLabel.append(note);
        const options = document.createElement("div");
        options.className = "booking-options";
        options.append(dateInput, partyLabel, noteLabel);
        const servicesPanel = document.getElementById("service-list").closest(".panel");
        servicesPanel.insertBefore(options, document.getElementById("service-list"));
        await loadCustomerBookings();
        render();
      }
    } catch (error) {
      document.getElementById("customer-view").replaceChildren(
        createEmpty("Unable to load this live partner portal: " + (error instanceof Error ? error.message : "unknown error"))
      );
      if (staffMode) showAdminLoginError(error instanceof Error ? error.message : "Unable to load the partner workspace.");
    }
  }

  initialize();
})();
