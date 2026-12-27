# Booking app

An appointment booking app for a barber shop. Customers pick a service, day and time. Staff log in to see the day's bookings, cancel them and mark days off.

![Booking page](docs/booking-page.png)

## Features

- Shows only the times that are really free, based on how long each service takes
- Prevents two people from booking the same time
- Password-protected staff page
- Cancelling a booking makes its time available again
- Days off and weekly opening hours
- Works on phones and computers

## Built with

- Node.js and Express
- SQLite, using the `node:sqlite` module built into Node
- Plain HTML, CSS and JavaScript, with no build step

## Run it

You need Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env   # then set ADMIN_PASSWORD in .env
npm start
```

Open http://localhost:3000. The staff page is at http://localhost:3000/admin.

Services, prices and opening hours are in `src/config.js`. Services are saved to the database on the first start, so delete `bookings.db` after changing them (this also deletes all bookings).

## Tests

```bash
npm test
```

The tests cover the time slot logic and the API, including double bookings and staff login.

## Project layout

```
src/     server, database, login and time slot logic
public/  booking page and staff page
test/    automated tests
```

## Security notes

- Booking input is checked on the server, and database queries use parameters
- The login cookie is `HttpOnly` and `SameSite=Strict`, and only a hash of its token is stored
- Login is locked for 15 minutes after 5 wrong passwords
- Set `NODE_ENV=production` behind HTTPS so the cookie is only sent over a secure connection

## Limitations

This is a small demo project. Before using it for a real business it would need:

- Protection against fake or automated bookings
- Confirmation by SMS or email, and a way for customers to cancel
- Support for more than one barber
