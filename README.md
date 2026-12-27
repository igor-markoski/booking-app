# Barber Booking

A booking system for a barber shop with several locations. Customers pick a shop on a map, choose a service, barber and time, and get a code to manage their booking. Staff see totals, a map of the shops and a weekly calendar.

![Booking page](docs/booking-page.png)

![Staff dashboard](docs/dashboard.png)

## Features

**Customers**
- Choose a shop on a street map or from a list
- Pick a barber, or "any barber" to get the least busy one
- See only the times that are really free
- Look up or cancel a booking with its code and phone number

**Staff**
- Totals for today and the next 7 days, including expected income
- Map showing how busy each shop is
- Weekly calendar with a column for each barber
- Upcoming, past and cancelled bookings, with search
- Days off for each shop

## Built with

- Node.js and Express
- SQLite, using the `node:sqlite` module built into Node
- Plain HTML, CSS and JavaScript, with no build step
- Leaflet with OpenStreetMap for the maps

## Run it

You need Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env   # then set ADMIN_PASSWORD in .env
npm start
```

Open http://localhost:3000. The staff page is at http://localhost:3000/admin.

To try it with made-up bookings, set `DEMO_DATA=true` in `.env` before the first start.

The shops, barbers, services and opening hours are in `src/config.js`. They are saved to the database on the first start, so delete `bookings.db` after changing them (this also deletes all bookings). Do the same if you ran an earlier version of this app.

## Tests

```bash
npm test
```

The tests cover the time slot logic and the API, including double bookings, cancelling and staff login.

## Project layout

```
src/         server, database, login and booking logic
src/routes/  customer and staff API
public/      web pages
test/        automated tests
```

## Security notes

- Input is checked on the server, and database queries use parameters
- A booking can only be seen or cancelled with both its code and phone number
- The number of bookings and failed lookups per address is limited
- The login cookie is `HttpOnly` and `SameSite=Strict`, and only a hash of its token is stored
- Login is locked for 15 minutes after 5 wrong passwords
- Set `NODE_ENV=production` behind HTTPS so the cookie is only sent over a secure connection

## Limitations

This is a demo project with made-up shops. Before using it for a real business it would need:

- Confirmation and reminders by SMS or email
- Verification of phone numbers, to stop fake bookings
- A way to add shops and barbers without editing the code
- A map service meant for heavier use than the public OpenStreetMap tiles
