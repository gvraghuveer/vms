import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';

const isConfigured =
  !SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
  !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY');

const supabase = isConfigured
  ? window.supabase?.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

function client() {
  if (!isConfigured) {
    throw new Error(
      'Supabase is not configured. Copy js/supabase-config.example.js to js/supabase-config.js and add your project URL and anon key.',
    );
  }
  if (!supabase) {
    throw new Error('The Supabase client library did not load. Check your internet connection and reload the page.');
  }
  return supabase;
}

async function result(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

const VEHICLE_DETAILS = '*, customers(name, phone, email, address)';
const APPOINTMENT_DETAILS =
  '*, vehicles(reg_number, make, model, odometer_km, customers(name, phone)), service_records(id)';
const INVOICE_DETAILS =
  '*, service_records(description, service_date, mileage_km, labour_cost, parts_cost, vehicles(reg_number, make, model, customers(name, phone, address)))';

export async function getUser() {
  const supabaseClient = client();
  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) return null;

  const { data, error } = await supabaseClient.auth.getUser();
  if (error) throw error;
  if (!data.user) return null;

  const access = await result(
    supabaseClient
      .from('staff_access')
      .select('user_id')
      .eq('user_id', data.user.id)
      .eq('is_active', true)
      .maybeSingle(),
  );
  if (!access) {
    const { error: signOutError } = await supabaseClient.auth.signOut();
    if (signOutError) throw signOutError;
    return null;
  }
  return data.user;
}

export async function login(email, password) {
  return result(client().auth.signInWithPassword({ email, password }));
}

export async function logout() {
  return result(client().auth.signOut());
}

export async function getCustomers() {
  return result(
    client()
      .from('customers')
      .select('*, vehicles(id, service_records(service_date))')
      .order('name'),
  );
}

export async function addCustomer(customer) {
  return result(client().from('customers').insert(customer).select().single());
}

export async function updateCustomer(id, customer) {
  return result(
    client().from('customers').update(customer).eq('id', id).select().single(),
  );
}

export async function deleteCustomer(id) {
  return result(client().from('customers').delete().eq('id', id));
}

export async function getVehicles() {
  return result(
    client()
      .from('vehicles')
      .select(VEHICLE_DETAILS)
      .order('reg_number'),
  );
}

export async function getVehiclesByCustomer(customerId) {
  return result(
    client()
      .from('vehicles')
      .select(VEHICLE_DETAILS)
      .eq('customer_id', customerId)
      .order('reg_number'),
  );
}

export async function addVehicle(vehicle) {
  return result(client().from('vehicles').insert(vehicle).select().single());
}

export async function updateVehicle(id, vehicle) {
  return result(
    client().from('vehicles').update(vehicle).eq('id', id).select().single(),
  );
}

export async function deleteVehicle(id) {
  return result(client().from('vehicles').delete().eq('id', id));
}

export async function getAppointments(status = null) {
  let query = client()
    .from('appointments')
    .select(APPOINTMENT_DETAILS)
    .order('scheduled_at', { ascending: true });

  if (status) query = query.eq('status', status);
  return result(query);
}

export async function getTodaysAppointments() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return result(
    client()
      .from('appointments')
      .select(APPOINTMENT_DETAILS)
      .gte('scheduled_at', start.toISOString())
      .lt('scheduled_at', end.toISOString())
      .order('scheduled_at'),
  );
}

export async function bookAppointment(appointment) {
  return result(
    client()
      .from('appointments')
      .insert(appointment)
      .select(APPOINTMENT_DETAILS)
      .single(),
  );
}

export async function setAppointmentStatus(id, status) {
  return result(
    client()
      .from('appointments')
      .update({ status })
      .eq('id', id)
      .select()
      .single(),
  );
}

export async function findVehicleByReg(regNumber) {
  return result(
    client()
      .from('vehicles')
      .select(VEHICLE_DETAILS)
      .eq('reg_number', regNumber.trim().toUpperCase())
      .maybeSingle(),
  );
}

export async function getServiceHistory(vehicleId = null) {
  let query = client()
    .from('service_records')
    .select('*, invoices(*), appointments(mechanic)')
    .order('service_date', { ascending: false });

  if (vehicleId) query = query.eq('vehicle_id', vehicleId);
  return result(query);
}

export async function completeAppointmentWithInvoice({
  appointmentId,
  mileageKm,
  labourCost,
  partsCost,
  gstPercent,
}) {
  return result(
    client().rpc('complete_appointment_with_invoice', {
      p_appointment_id: appointmentId,
      p_mileage_km: mileageKm,
      p_labour_cost: labourCost,
      p_parts_cost: partsCost,
      p_gst_percent: gstPercent,
    }),
  );
}

export async function getInvoices(status = null) {
  let query = client()
    .from('invoices')
    .select(INVOICE_DETAILS)
    .order('issued_at', { ascending: false });

  if (status) query = query.eq('status', status);
  return result(query);
}

export async function getInvoiceById(id) {
  return result(
    client()
      .from('invoices')
      .select(INVOICE_DETAILS)
      .eq('id', id)
      .single(),
  );
}

export async function markInvoicePaid(id) {
  return result(
    client()
      .from('invoices')
      .update({ status: 'Paid' })
      .eq('id', id)
      .eq('status', 'Unpaid')
      .select()
      .single(),
  );
}
