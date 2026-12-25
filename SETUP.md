# Nudgely · Google setup (one time)

Nudgely signs in to your own Google account straight from the browser. There is no server. You need a free Google Cloud "Client ID" once.

1. Open https://console.cloud.google.com and sign in with the Google account you use for your calendar.
2. Create a new project named **Nudgely**.
3. **APIs & Services > Library**: search **Google Calendar API** and press **Enable**.
4. **Google Auth Platform** (older screens call it **OAuth consent screen**): press Get started, app name **Nudgely**, your email as support and contact email, audience **External**. Save.
5. **Audience > Test users**: add your own Gmail address. (While the app stays in "Testing", only test users can sign in.)
6. **Clients > Create client** (or **Credentials > Create credentials > OAuth client ID**): application type **Web application**, name Nudgely.
7. **Authorised JavaScript origins**: add `https://bkar81.github.io`. Leave **Authorised redirect URIs** empty. Press Create.
8. Copy the **Client ID** (it ends with `.apps.googleusercontent.com`).
9. Open Nudgely > Settings (gear) > paste the Client ID > **Connect Google**.
10. Google shows "Google hasn't verified this app". That is normal for your own personal app: press **Continue** and allow the calendar access.
11. Do the same Connect on your phone and on your PC. Both use the same Client ID and share notes through the **Nudgely** calendar.

## Good to know
- Nudgely creates one new calendar named **Nudgely** and writes only there. Your other calendars are read only, to show and read out today's events.
- To keep your Google Calendar view clean, untick **Nudgely** under *My calendars*. Hidden calendars normally still send alerts, but check once on your phone that a test note's alert arrives.
- "Extra Google alerts" (Settings): Google can't alert after an event starts, so a nagging note's event is placed a little after the real due time, with alerts counted back from it. The real due time is in the event's description and in the app.
- Google sign-in lasts about an hour. When the chip at the top says **Reconnect**, tap it.
- If Connect fails with a permission error, turn on **Use full calendar permission** in Settings and connect again.
