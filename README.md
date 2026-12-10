# Torque

Torque is a browser-based vehicle service management app for service-centre staff. Supabase provides authentication and the database.

## Demo sign-in

Use the staff account below to try the app:

- **Email:** `staff@example.com`
- **Password:** Obtain the demo password from the project owner.

The account must exist in the Supabase project's Auth users and have an active row in `public.staff_access`. If it has not been provisioned in the Supabase project you are using, create the Auth user and grant staff access as described below. Change the demo account password before using the app with real customer data; passwords should not be stored in this repository.

## Setup

1. Create or open the Torque Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). This creates the tables, row-level security policies, and service-completion function.
3. In Supabase **Authentication → Users**, create the demo staff user listed above (or use an existing staff user).
4. Grant the user access from the SQL Editor:

   ```sql
   insert into public.staff_access (user_id)
   select id from auth.users where email = 'staff@example.com'
   on conflict (user_id) do update set is_active = true;
   ```

5. Copy `js/supabase-config.example.js` to `js/supabase-config.js` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY` from the Supabase project settings. The anon key is intended for browser use; never put a service-role key in the app.
6. Open the project folder in VS Code. Start a local static web server (for example, with the **Live Server** extension), then use **Live Share → Share Server** to share that server's port with participants. Open the shared URL in a browser. Live Share shares the running server; it does not replace the static web server.

The app loads JavaScript modules, so use the Live Server/Live Share URL instead of opening an HTML file directly.

## Typical workflow

1. Sign in with an active staff account.
2. In **Customers**, add the customer and their contact details.
3. In **Vehicles**, register the vehicle under that customer and enter its year, fuel type, and current odometer.
4. In **Appointments**, select the customer, select one of their vehicles, choose a service and schedule a future date and time.
5. When work begins, select **Start job**. To finish, choose **Complete & invoice**, enter the service odometer and costs, and save. The odometer cannot be lower than the vehicle's current reading.
6. Find the completed visit in **Service history**. The page lists saved service records from Supabase by default; its search filters by vehicle number, make, model, or customer name.
7. Open **Billing** to view the generated invoice, mark an unpaid invoice as paid, or print it.

## Form validation

- Customer names must be 2–100 letters (spaces and common name punctuation are allowed). Phone numbers must be exactly 10 digits and start with 6–9. Email is checked by the browser; an address, if entered, must contain at least 5 non-space characters.
- Vehicle registrations must match a supported Indian registration format, such as `KA 05 MJ 2231` or `22BH1234AA`. Make and model must each be 2–80 letters/numbers; year must be from 1886 through next year; odometer must be a whole number from 0 to 2,147,483,647 km.
- Appointment customer, vehicle, service, date, and time are required. Dates and times cannot be in the past; the optional complaint is limited to 1,000 characters.
- Service completion requires a whole-number odometer no lower than the vehicle's saved odometer, non-negative labour and parts costs (up to ₹9,999,999,999.99 each), and GST from 0% to 100%.

These browser checks help prevent invalid entries. Supabase policies and database constraints remain the authority for access and stored data.

## Project layout

```text
index.html                    Redirects to the login page
pages/                        Login and service-management screens
css/styles.css                Shared application styles
js/script.js                  Page behavior, data rendering, and form validation
js/supabase.js                Supabase queries and authentication
js/supabase-config.js          Project URL and browser anon key
js/supabase-config.example.js Supabase configuration template
supabase/schema.sql           Database schema, policies, and invoice function
```
