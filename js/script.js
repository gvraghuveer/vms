import * as db from './supabase.js';

const $ = (selector, root = document) => root.querySelector(selector);
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
const money = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const formatDate = (value) =>
  new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const formatTime = (value) =>
  new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const statusClass = (status) => ({
  Scheduled: 'pill-booked',
  'In Progress': 'pill-in-progress',
  Completed: 'pill-done',
  Cancelled: 'pill-cancelled',
  Paid: 'pill-paid',
  Unpaid: 'pill-unpaid',
})[status] || 'pill-booked';
const statusBadge = (status) =>
  `<span class="pill ${statusClass(status)}">${esc(status)}</span>`;
const page = location.pathname.split('/').pop() || 'index.html';

function toast(message, error = false) {
  const element = $('#toast');
  if (!element) {
    const loginError = $('#loginError');
    if (loginError) {
      loginError.textContent = message;
      loginError.classList.remove('hidden');
    }
    return;
  }
  element.textContent = message;
  element.className = `toast${error ? ' error' : ''}`;
  clearTimeout(element._timer);
  element._timer = setTimeout(() => {
    element.classList.add('hidden');
  }, 3500);
}

function reportError(error) {
  console.error(error);
  toast(error instanceof Error ? error.message : 'Something went wrong.', true);
}

function listen(selector, eventName, handler, root = document) {
  const element = $(selector, root);
  if (element) {
    element.addEventListener(eventName, async (event) => {
      try {
        await handler(event);
      } catch (error) {
        reportError(error);
      }
    });
  }
}

function submit(selector, handler) {
  listen(selector, 'submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    formValidations.get(form)?.();
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form).entries());
    await handler(values, form);
  });
}

const formValidations = new WeakMap();

function setupFormValidation(form, validators = {}) {
  const fields = Array.from(form.elements)
    .filter((field) => typeof field.setCustomValidity === 'function');
  const touched = new Set();
  let submitted = false;
  const validate = () => {
    fields.forEach((field) => {
      if (!field.willValidate) {
        field.classList.remove('invalid');
        field.removeAttribute('aria-invalid');
        return;
      }
      let message = validators[field.name]?.(field.value) || '';
      if (!message && field.required && field.type === 'text' &&
          field.value && !field.value.trim()) {
        message = 'Enter a value that is not only spaces.';
      }
      field.setCustomValidity(message);
      const invalid = !field.validity.valid;
      const showInvalid = invalid && (submitted || touched.has(field));
      field.classList.toggle('invalid', showInvalid);
      if (showInvalid) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    });
  };

  fields.forEach((field) => {
    const handleChange = () => {
      touched.add(field);
      validate();
    };
    field.addEventListener('input', handleChange);
    field.addEventListener('change', handleChange);
    field.addEventListener('invalid', () => {
      field.classList.add('invalid');
      field.setAttribute('aria-invalid', 'true');
    });
  });
  form.addEventListener('invalid', (event) => {
    if (fields.includes(event.target)) {
      submitted = true;
      validate();
    }
  }, true);
  form.addEventListener('reset', () => setTimeout(() => {
    submitted = false;
    touched.clear();
    validate();
  }, 0));
  formValidations.set(form, validate);
  return validate;
}

function ensureHiddenInput(form, name) {
  let input = $(`[name="${name}"]`, form);
  if (!input) {
    input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    form.append(input);
  }
  return input;
}

function setModalOpen(modal, open) {
  modal?.classList.toggle('open', open);
}

async function initializeNavigation() {
  const user = await db.getUser();
  if (!user) {
    location.href = 'login.html';
    return false;
  }

  const name = $('#userName');
  const initials = $('#userInitials');
  if (name) name.textContent = user.email || 'Staff member';
  if (initials) {
    initials.textContent = (user.email || 'S').slice(0, 2).toUpperCase();
  }

  document.querySelectorAll('.sidebar nav a').forEach((link) => {
    link.classList.toggle('active', link.getAttribute('href') === page);
  });

  listen('#logoutBtn', 'click', async () => {
    await db.logout();
    location.href = 'login.html';
  });
  return true;
}

async function loginPage() {
  if (await db.getUser()) {
    location.href = 'dashboard.html';
    return;
  }

  setupFormValidation($('#loginForm'));
  submit('#loginForm', async (values, form) => {
    const button = $('button[type="submit"]', form);
    const error = $('#loginError');
    if (button) button.disabled = true;
    error?.classList.add('hidden');
    try {
      await db.login(values.email.trim(), values.password);
      if (!(await db.getUser())) {
        if (error) {
          error.textContent = 'This account does not have active staff access. Contact your administrator.';
          error.classList.remove('hidden');
        }
        return;
      }
      location.href = 'dashboard.html';
    } catch (failure) {
      if (error) {
        error.textContent = 'Unable to sign in. Check your credentials and try again.';
        error.classList.remove('hidden');
      }
      console.error(failure);
    } finally {
      if (button) button.disabled = false;
    }
  });
}

async function dashboardPage() {
  const [appointments, invoices] = await Promise.all([
    db.getTodaysAppointments(),
    db.getInvoices(),
  ]);
  $('#todayDate').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const booked = appointments.filter((item) => item.status === 'Scheduled').length;
  const inProgress = appointments.filter((item) => item.status === 'In Progress').length;
  const completed = appointments.filter((item) => item.status === 'Completed').length;
  const today = new Date();
  const revenue = invoices
    .filter((invoice) => invoice.status === 'Paid' &&
      new Date(invoice.issued_at).toDateString() === today.toDateString())
    .reduce((sum, invoice) => sum + Number(invoice.total), 0);

  $('#statBooked').textContent = String(appointments.length);
  $('#statInBay').textContent = String(inProgress);
  $('#statReady').textContent = String(completed);
  $('#statBilled').textContent = money(revenue);

  $('#todayTable').innerHTML = appointments.length
    ? appointments.map((appointment) => `<tr>
        <td>${esc(formatTime(appointment.scheduled_at))}</td>
        <td>${esc(appointment.vehicles.customers.name)}</td>
        <td><span class="plate">${esc(appointment.vehicles.reg_number)}</span></td>
        <td>${esc(appointment.service_type)}</td>
        <td>${statusBadge(appointment.status)}</td>
      </tr>`).join('')
    : '<tr><td colspan="5">No appointments today.</td></tr>';

  const active = appointments.filter((appointment) =>
    ['Scheduled', 'In Progress'].includes(appointment.status));
  $('#bayBoard').innerHTML = active.length
    ? active.map((appointment, index) => `<article class="bay ${appointment.status === 'In Progress' ? 'status-progress' : 'status-waiting'}">
        <header><span class="bay-no">Bay ${index + 1}</span>${statusBadge(appointment.status)}</header>
        <p class="plate">${esc(appointment.vehicles.reg_number)}</p>
        <p>${esc(appointment.vehicles.make)} ${esc(appointment.vehicles.model)} · ${esc(appointment.service_type)}</p>
        <small>${esc(appointment.vehicles.customers.name)}${appointment.mechanic ? ` · Mechanic: ${esc(appointment.mechanic)}` : ''}</small>
      </article>`).join('')
    : '<p class="empty">No vehicles are currently in service.</p>';
}

async function customersPage() {
  let customers = [];
  const modal = $('#customerModal');
  const form = $('#customerForm');
  setupFormValidation(form, {
    name: (value) => {
      if (!value) return '';
      return /^\p{L}[\p{L}\p{M} .'-]{1,99}$/u.test(value.trim())
        ? ''
        : 'Enter a name with at least 2 letters; numbers are not allowed.';
    },
    phone: (value) => {
      if (!value) return '';
      return /^[6-9]\d{9}$/.test(value.trim())
        ? ''
        : 'Enter a 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
    },
    address: (value) => {
      if (!value.trim()) return '';
      return value.trim().length >= 5
        ? ''
        : 'Enter at least 5 characters for the address.';
    },
    email: (value) => value && value !== value.trim()
      ? 'Remove spaces before or after the email address.'
      : '',
  });
  const idInput = ensureHiddenInput(form, 'id');
  const search = $('#customerSearch');

  const render = (items) => {
    $('#customerTable').innerHTML = items.length
      ? items.map((customer) => {
          const vehicles = customer.vehicles || [];
          const visits = vehicles.flatMap((vehicle) =>
            (vehicle.service_records || []).map((record) => record.service_date));
          const lastVisit = visits.sort((a, b) => new Date(b) - new Date(a))[0];
          return `<tr>
            <td><span class="customer-name"><span class="avatar">${esc(customer.name.slice(0, 2).toUpperCase())}</span>${esc(customer.name)}</span></td>
            <td>${esc(customer.phone)}</td><td>${esc(customer.email || '-')}</td>
            <td>${vehicles.length}</td><td>${lastVisit ? esc(formatDate(lastVisit)) : '-'}</td>
            <td class="row-actions">
              <button class="btn btn-sm" data-edit="${esc(customer.id)}">Edit</button>
              <button class="btn btn-sm" data-delete="${esc(customer.id)}">Delete</button>
            </td>
          </tr>`;
        }).join('')
      : '';
    $('#customerEmpty')?.classList.toggle('hidden', items.length > 0);
  };
  const load = async () => {
    customers = await db.getCustomers();
    render(customers);
  };
  const reset = () => {
    form.reset();
    idInput.value = '';
    $('.modal-head h2', form).textContent = 'Add customer';
  };

  listen('#addCustomerBtn', 'click', () => {
    reset();
    setModalOpen(modal, true);
  });
  modal?.querySelectorAll('.modal-close, .modal-close-btn').forEach((button) => {
    button.addEventListener('click', () => setModalOpen(modal, false));
  });
  listen('#customerSearch', 'input', (event) => {
    const query = event.target.value.trim().toLowerCase();
    render(customers.filter((customer) =>
      customer.name.toLowerCase().includes(query) || customer.phone.toLowerCase().includes(query)));
  });
  listen('#customerTable', 'click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const customer = customers.find((item) => item.id === button.dataset.edit);
    if (customer) {
      idInput.value = customer.id;
      for (const field of ['name', 'phone', 'email', 'address']) {
        form.elements[field].value = customer[field] || '';
      }
      $('.modal-head h2', form).textContent = 'Edit customer';
      setModalOpen(modal, true);
      return;
    }
    if (button.dataset.delete && confirm('Delete this customer and their vehicles, appointments, and service history?')) {
      await db.deleteCustomer(button.dataset.delete);
      toast('Customer deleted');
      await load();
    }
  });
  submit('#customerForm', async (values) => {
    const customer = {
      name: values.name.trim(),
      phone: values.phone.trim(),
      email: values.email.trim() || null,
      address: values.address.trim() || null,
    };
    if (idInput.value) {
      await db.updateCustomer(idInput.value, customer);
      toast('Customer updated');
    } else {
      await db.addCustomer(customer);
      toast('Customer added');
    }
    setModalOpen(modal, false);
    reset();
    await load();
  });
  await load();
}

async function vehiclesPage() {
  let vehicles = [];
  const modal = $('#vehicleModal');
  const form = $('#vehicleForm');
  const yearInput = form.elements.year;
  yearInput.max = String(new Date().getFullYear() + 1);
  setupFormValidation(form, {
    reg_number: (value) => {
      if (!value) return '';
      const registration = value.trim().toUpperCase().replace(/\s+/g, ' ');
      return /^(?:[A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/.test(registration)
        ? ''
        : 'Enter a valid Indian registration, for example KA 05 MJ 2231 or 22BH1234AA.';
    },
    make: (value) => {
      if (!value) return '';
      return /^[\p{L}\p{M}\d][\p{L}\p{M}\d .&'()/+\-]{1,79}$/u.test(value.trim())
        ? ''
        : 'Enter a make with 2 to 80 letters or numbers.';
    },
    model: (value) => {
      if (!value) return '';
      return /^[\p{L}\p{M}\d][\p{L}\p{M}\d .&'()/+\-]{1,79}$/u.test(value.trim())
        ? ''
        : 'Enter a model with 2 to 80 letters or numbers.';
    },
    year: (value) => {
      if (!value) return '';
      const year = Number(value);
      return Number.isInteger(year) && year >= 1886 && year <= Number(yearInput.max)
        ? ''
        : `Enter a whole year from 1886 to ${yearInput.max}.`;
    },
    odometer_km: (value) => {
      if (!value) return '';
      const odometer = Number(value);
      return Number.isInteger(odometer) && odometer >= 0 && odometer <= 2147483647
        ? ''
        : 'Enter a whole-number odometer reading from 0 to 2,147,483,647 km.';
    },
  });
  const idInput = ensureHiddenInput(form, 'id');

  const render = (items) => {
    $('#vehicleGrid').innerHTML = items.length
      ? items.map((vehicle) => `<article class="card vehicle">
          <p class="plate">${esc(vehicle.reg_number)}</p>
          <h3>${esc(vehicle.make)} ${esc(vehicle.model)}${vehicle.year ? ` ${esc(vehicle.year)}` : ''}</h3>
          <dl><dt>Owner</dt><dd>${esc(vehicle.customers.name)}</dd>
            <dt>Fuel</dt><dd>${esc(vehicle.fuel_type || '-')}</dd>
            <dt>Odometer</dt><dd>${Number(vehicle.odometer_km || 0).toLocaleString('en-IN')} km</dd></dl>
          <div class="actions">
            <a href="history.html?vehicle=${encodeURIComponent(vehicle.reg_number)}" class="btn btn-sm">View history</a>
            <button class="btn btn-sm" data-edit="${esc(vehicle.id)}">Edit</button>
            <button class="btn btn-sm" data-delete="${esc(vehicle.id)}">Delete</button>
          </div>
        </article>`).join('')
      : '<p class="empty">No vehicles found. Add one to get started.</p>';
  };
  const load = async () => {
    vehicles = await db.getVehicles();
    filter($('#vehicleSearch').value);
  };
  const filter = (value) => {
    const query = value.trim().toLowerCase();
    render(vehicles.filter((vehicle) =>
      `${vehicle.reg_number} ${vehicle.make} ${vehicle.model}`.toLowerCase().includes(query)));
  };
  const reset = () => {
    form.reset();
    idInput.value = '';
  };
  const loadCustomers = async (selectedId = '') => {
    const customers = await db.getCustomers();
    $('#ownerSelect').innerHTML = '<option value="">Choose a customer</option>' +
      customers.map((customer) => `<option value="${esc(customer.id)}" ${customer.id === selectedId ? 'selected' : ''}>${esc(customer.name)} (${esc(customer.phone)})</option>`).join('');
  };

  listen('#addVehicleBtn', 'click', async () => {
    reset();
    await loadCustomers();
    setModalOpen(modal, true);
  });
  modal?.querySelectorAll('.modal-close, .modal-close-btn').forEach((button) => {
    button.addEventListener('click', () => setModalOpen(modal, false));
  });
  listen('#vehicleSearch', 'input', (event) => filter(event.target.value));
  listen('#vehicleGrid', 'click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const vehicle = vehicles.find((item) => item.id === button.dataset.edit);
    if (vehicle) {
      reset();
      await loadCustomers(vehicle.customer_id);
      idInput.value = vehicle.id;
      for (const field of ['customer_id', 'reg_number', 'make', 'model', 'year', 'fuel_type', 'odometer_km']) {
        form.elements[field].value = vehicle[field] ?? '';
      }
      setModalOpen(modal, true);
      return;
    }
    if (button.dataset.delete && confirm('Delete this vehicle and its appointments and service history?')) {
      await db.deleteVehicle(button.dataset.delete);
      toast('Vehicle deleted');
      await load();
    }
  });
  submit('#vehicleForm', async (values) => {
    const vehicle = {
      customer_id: values.customer_id,
      reg_number: values.reg_number.trim().toUpperCase().replace(/\s+/g, ' '),
      make: values.make.trim(),
      model: values.model.trim(),
      year: values.year ? Number(values.year) : null,
      fuel_type: values.fuel_type || null,
      odometer_km: values.odometer_km ? Number(values.odometer_km) : 0,
    };
    if (idInput.value) {
      await db.updateVehicle(idInput.value, vehicle);
      toast('Vehicle updated');
    } else {
      await db.addVehicle(vehicle);
      toast('Vehicle added');
    }
    setModalOpen(modal, false);
    reset();
    await load();
  });
  await loadCustomers();
  await load();
}

async function appointmentsPage() {
  let appointments = [];
  let vehicles = [];
  const filterButtons = document.querySelectorAll('#statusFilter button');
  let selectedStatus = null;
  const appointmentForm = $('#appointmentForm');
  const customerSelect = $('#appointmentCustomer');
  const vehicleSelect = $('#appointmentVehicle');
  const dateInput = appointmentForm.elements.date;
  const timeInput = appointmentForm.elements.time;
  const table = $('#appointmentTable');
  const completionModal = $('#completionModal');
  const completionForm = $('#completionForm');
  const mileageInput = completionForm.elements.mileage_km;
  let minimumMileage = 0;
  const localDate = (date) => [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
  const today = () => localDate(new Date());
  const updateScheduleMinimum = () => {
    const now = new Date();
    const currentDate = localDate(now);
    dateInput.min = currentDate;
    timeInput.min = dateInput.value === currentDate
      ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      : '';
  };
  updateScheduleMinimum();
  setupFormValidation(appointmentForm, {
    date: (value) => value && value < today()
      ? 'Choose today or a future date.'
      : '',
    time: (value) => {
      if (!value || dateInput.value !== today()) return '';
      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      return value <= currentTime ? 'Choose a future time.' : '';
    },
    notes: (value) => value && !value.trim()
      ? 'Enter a complaint or leave the field blank.'
      : '',
  });
  setupFormValidation(completionForm, {
    mileage_km: (value) => {
      if (!value) return '';
      return Number.isInteger(Number(value)) && Number(value) >= minimumMileage
        ? ''
        : `Enter a whole-number reading of at least ${minimumMileage} km.`;
    },
    labour_cost: (value) => {
      if (!value) return '';
      return /^\d{1,10}(?:\.\d{1,2})?$/.test(value) && Number(value) <= 9999999999.99
        ? ''
        : 'Enter a non-negative labour cost with no more than 2 decimal places.';
    },
    parts_cost: (value) => {
      if (!value) return '';
      return /^\d{1,10}(?:\.\d{1,2})?$/.test(value) && Number(value) <= 9999999999.99
        ? ''
        : 'Enter a non-negative parts cost with no more than 2 decimal places.';
    },
    gst_percent: (value) => {
      if (!value) return '';
      return /^(?:\d{1,2}(?:\.\d{1,2})?|100(?:\.0{1,2})?)$/.test(value)
        ? ''
        : 'Enter GST from 0% to 100%, with no more than 2 decimal places.';
    },
  });

  const populateVehicles = (customerId) => {
    const availableVehicles = vehicles.filter((vehicle) => vehicle.customer_id === customerId);
    vehicleSelect.innerHTML = availableVehicles.length
      ? '<option value="">Choose a vehicle</option>' +
        availableVehicles.map((vehicle) =>
          `<option value="${esc(vehicle.id)}">${esc(vehicle.reg_number)} — ${esc(vehicle.make)} ${esc(vehicle.model)}</option>`,
        ).join('')
      : '<option value="">No vehicles for this customer</option>';
    vehicleSelect.disabled = availableVehicles.length === 0;
  };

  customerSelect.addEventListener('change', () => populateVehicles(customerSelect.value));
  appointmentForm.addEventListener('reset', () => {
    setTimeout(() => {
      vehicleSelect.innerHTML = '<option value="">Choose a customer first</option>';
      vehicleSelect.disabled = true;
      updateScheduleMinimum();
    }, 0);
  });
  dateInput.addEventListener('change', updateScheduleMinimum);

  const render = () => {
    const items = selectedStatus
      ? appointments.filter((appointment) => appointment.status === selectedStatus)
      : appointments;
    table.innerHTML = items.length
      ? items.map((appointment) => `<tr>
          <td>${esc(formatDate(appointment.scheduled_at))}</td>
          <td>${esc(formatTime(appointment.scheduled_at))}</td>
          <td>${esc(appointment.vehicles.customers.name)}</td>
          <td><span class="plate">${esc(appointment.vehicles.reg_number)}</span></td>
          <td>${esc(appointment.service_type)}</td>
          <td>${statusBadge(appointment.status)}</td>
          <td class="row-actions">${appointment.status === 'Scheduled'
            ? `<button class="btn btn-sm" data-action="In Progress" data-id="${esc(appointment.id)}">Start job</button>`
            : ''}${['Scheduled', 'In Progress'].includes(appointment.status)
            ? `<button class="btn btn-sm" data-action="Cancelled" data-id="${esc(appointment.id)}">Cancel</button>`
            : ''}${appointment.status === 'In Progress' ||
                (appointment.status === 'Completed' &&
                  !(Array.isArray(appointment.service_records)
                    ? appointment.service_records.length
                    : appointment.service_records))
            ? `<button class="btn btn-sm" data-action="Completed" data-id="${esc(appointment.id)}">${appointment.status === 'Completed' ? 'Create invoice' : 'Complete & invoice'}</button>`
            : ''}</td>
        </tr>`).join('')
      : '<tr><td colspan="7">No appointments for this filter.</td></tr>';
  };
  const load = async () => {
    appointments = await db.getAppointments();
    render();
  };
  vehicles = await db.getVehicles();
  const customers = [...new Map(vehicles.map((vehicle) => [
    vehicle.customer_id,
    vehicle.customers,
  ])).entries()]
    .map(([id, customer]) => ({ id, ...customer }))
    .sort((left, right) => left.name.localeCompare(right.name));
  customerSelect.innerHTML = '<option value="">Choose a customer</option>' +
    customers.map((customer) =>
      `<option value="${esc(customer.id)}">${esc(customer.name)} (${esc(customer.phone)})</option>`,
    ).join('');

  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      selectedStatus = button.dataset.status === 'all'
        ? null
        : ({ booked: 'Scheduled', 'in-progress': 'In Progress', done: 'Completed', cancelled: 'Cancelled' })[button.dataset.status];
      filterButtons.forEach((item) => item.classList.toggle('active', item === button));
      render();
    });
  });
  listen('#appointmentTable', 'click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    if (button.dataset.action === 'Completed') {
      const appointment = appointments.find((item) => item.id === button.dataset.id);
      if (!appointment) throw new Error('Appointment not found. Refresh and try again.');
      completionForm.elements.appointment_id.value = appointment.id;
      minimumMileage = Number(appointment.vehicles.odometer_km || 0);
      mileageInput.min = String(minimumMileage);
      mileageInput.value = String(minimumMileage);
      setModalOpen(completionModal, true);
      return;
    }
    await db.setAppointmentStatus(button.dataset.id, button.dataset.action);
    toast(`Appointment ${button.dataset.action.toLowerCase()}`);
    await load();
  });
  completionModal?.querySelectorAll('.modal-close, .modal-close-btn').forEach((button) => {
    button.addEventListener('click', () => setModalOpen(completionModal, false));
  });
  submit('#completionForm', async (values, form) => {
    const invoiceId = await db.completeAppointmentWithInvoice({
      appointmentId: values.appointment_id,
      mileageKm: Number(values.mileage_km),
      labourCost: Number(values.labour_cost),
      partsCost: Number(values.parts_cost),
      gstPercent: Number(values.gst_percent),
    });
    setModalOpen(completionModal, false);
    form.reset();
    form.elements.gst_percent.value = '18';
    toast(`Service completed. Invoice #${String(invoiceId).slice(0, 8).toUpperCase()} created.`);
    await load();
  });
  submit('#appointmentForm', async (values, form) => {
    const scheduledAt = new Date(`${values.date}T${values.time}`);
    if (Number.isNaN(scheduledAt.getTime())) throw new Error('Choose a valid appointment date and time.');
    await db.bookAppointment({
      vehicle_id: values.vehicle_id,
      service_type: values.service_type,
      mechanic: values.mechanic || null,
      scheduled_at: scheduledAt.toISOString(),
      notes: values.notes.trim() || null,
    });
    toast('Appointment booked');
    form.reset();
    await load();
  });
  await load();
}

async function historyPage() {
  const input = $('#historySearch');
  const historyList = $('#historyList');
  const empty = $('#historyEmpty');
  const [records, vehicles] = await Promise.all([
    db.getServiceHistory(),
    db.getVehicles(),
  ]);
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const render = (searchTerm = '') => {
    const query = searchTerm.trim().toUpperCase();
    const filteredRecords = records.filter((record) => {
      const vehicle = vehicleById.get(record.vehicle_id);
      if (!vehicle) return false;
      const searchable = `${vehicle.reg_number} ${vehicle.make} ${vehicle.model} ${vehicle.customers.name}`;
      return searchable.toUpperCase().includes(query) ||
        vehicle.reg_number.replace(/\s+/g, '').toUpperCase().includes(query.replace(/\s+/g, ''));
    });
    historyList.innerHTML = filteredRecords.map((record) => {
      const vehicle = vehicleById.get(record.vehicle_id);
      const invoice = Array.isArray(record.invoices)
        ? record.invoices[0]
        : record.invoices;
      const mechanic = record.appointments?.mechanic;
      return `<li><time>${esc(formatDate(record.service_date))}</time>
        <h3>${esc(record.description)}</h3>
        <p><span class="plate">${esc(vehicle.reg_number)}</span>
          ${esc(vehicle.make)} ${esc(vehicle.model)}${vehicle.year ? ` ${esc(vehicle.year)}` : ''}
          · ${esc(vehicle.customers.name)}</p>
        <p>${record.mileage_km == null ? '' : `${Number(record.mileage_km).toLocaleString('en-IN')} km · `}
          ${mechanic ? `Mechanic: ${esc(mechanic)} · ` : ''}
          ${invoice ? `${money(invoice.total)} · ${esc(invoice.status)}` : 'Invoice not available'}</p>
        <p class="parts">Labour ${money(record.labour_cost)} · Parts ${money(record.parts_cost)}</p></li>`;
    }).join('');
    empty.innerHTML = query && records.length
      ? '<strong>No matching service history</strong>Try another vehicle number, make, model, or customer name.'
      : '<strong>No service visits yet</strong>Complete an appointment to add its service record here.';
    empty.classList.toggle('hidden', filteredRecords.length > 0);
  };

  listen('#historySearch', 'input', (event) => render(event.target.value));
  const vehicle = new URLSearchParams(location.search).get('vehicle');
  if (vehicle) input.value = vehicle;
  render(input.value);
}

async function billingPage() {
  let invoices = [];
  let selectedInvoiceId = new URLSearchParams(location.search).get('invoice');
  const status = $('#invoiceStatus');
  const markPaidButton = $('#markPaidBtn');
  const invoiceItems = $('#invoiceItems');

  const renderInvoice = (invoice) => {
    const record = invoice.service_records;
    const vehicle = record.vehicles;
    const customer = vehicle.customers;
    const tax = Number(invoice.total) - Number(invoice.subtotal);
    $('#invoice h2').textContent = `Invoice #${invoice.id.slice(0, 8).toUpperCase()}`;
    status.textContent = invoice.status;
    status.className = `pill ${statusClass(invoice.status)}`;
    const meta = document.querySelector('.invoice-meta');
    meta.innerHTML = `<div><small>Billed to</small><strong>${esc(customer.name)}</strong><span>${esc(customer.phone)}</span></div>
      <div><small>Vehicle</small><strong>${esc(vehicle.reg_number)}</strong><span>${esc(vehicle.make)} ${esc(vehicle.model)}</span></div>
      <div><small>Date</small><strong>${esc(formatDate(invoice.issued_at))}</strong></div>`;
    invoiceItems.innerHTML = `<tr><td>${esc(record.description)} — labour</td><td>1</td>
        <td class="num">${money(record.labour_cost)}</td><td class="num">${money(record.labour_cost)}</td></tr>
      <tr><td>Parts</td><td>1</td><td class="num">${money(record.parts_cost)}</td><td class="num">${money(record.parts_cost)}</td></tr>`;
    document.querySelector('#invoice tfoot').innerHTML = `<tr><td colspan="3">Subtotal</td><td class="num">${money(invoice.subtotal)}</td></tr>
      <tr><td colspan="3">GST (${esc(invoice.gst_percent)}%)</td><td class="num">${money(tax)}</td></tr>
      <tr class="total"><td colspan="3">Total</td><td class="num">${money(invoice.total)}</td></tr>`;
    markPaidButton.disabled = invoice.status !== 'Unpaid';
    markPaidButton.dataset.invoiceId = invoice.id;
  };
  const load = async () => {
    invoices = await db.getInvoices();
    $('#invoiceTable').innerHTML = invoices.length
      ? invoices.map((invoice) => {
          const record = invoice.service_records;
          const vehicle = record.vehicles;
          return `<tr><td>INV-${invoice.id.slice(0, 8).toUpperCase()}</td>
            <td>${esc(vehicle.customers.name)}</td><td><span class="plate">${esc(vehicle.reg_number)}</span></td>
            <td>${esc(formatDate(invoice.issued_at))}</td><td class="num">${money(invoice.total)}</td>
            <td>${statusBadge(invoice.status)}</td>
            <td><button class="btn btn-sm" data-invoice-id="${esc(invoice.id)}">View</button></td></tr>`;
        }).join('')
      : '<tr><td colspan="7">No invoices yet.</td></tr>';
    if (invoices.length) {
      const selectedInvoice = invoices.find((invoice) => invoice.id === selectedInvoiceId);
      const invoice = selectedInvoice || invoices[0];
      selectedInvoiceId = invoice.id;
      renderInvoice(invoice);
    } else {
      $('#invoice h2').textContent = 'No invoice selected';
      status.textContent = 'No invoices';
      status.className = 'pill';
      document.querySelector('.invoice-meta').innerHTML = '';
      invoiceItems.innerHTML = '<tr><td colspan="4">No service invoices have been created yet.</td></tr>';
      document.querySelector('#invoice tfoot').innerHTML = '';
      markPaidButton.disabled = true;
      delete markPaidButton.dataset.invoiceId;
    }
  };

  listen('#invoiceTable', 'click', (event) => {
    const button = event.target.closest('button[data-invoice-id]');
    if (!button) return;
    const invoice = invoices.find((item) => item.id === button.dataset.invoiceId);
    if (!invoice) throw new Error('Invoice not found. Refresh and try again.');
    selectedInvoiceId = invoice.id;
    renderInvoice(invoice);
  });
  listen('#markPaidBtn', 'click', async () => {
    const invoiceId = markPaidButton.dataset.invoiceId;
    if (!invoiceId || markPaidButton.disabled) return;
    await db.markInvoicePaid(invoiceId);
    toast('Invoice marked as paid');
    await load();
  });
  await load();
}

const routes = {
  'appointments.html': appointmentsPage,
  'billing.html': billingPage,
  'customers.html': customersPage,
  'dashboard.html': dashboardPage,
  'history.html': historyPage,
  'vehicles.html': vehiclesPage,
};

async function initialize() {
  try {
    if (page === 'login.html') {
      await loginPage();
      return;
    }
    if (page === 'index.html') {
      location.replace('pages/login.html');
      return;
    }
    if (await initializeNavigation()) {
      const route = routes[page];
      if (route) await route();
    }
  } catch (error) {
    reportError(error);
  }
}

initialize();
