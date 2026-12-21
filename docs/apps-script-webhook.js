// Google Apps Script web app that receives the anonymous question log from the chat route
// (lib/analytics.ts) and adds one row per message to the "Log" tab of the question log sheet.
//
// Setup (done once, in the Google account that owns the sheet):
// 1. In the sheet: Extensions > Apps Script, paste this file into Code.gs, set SHEET_ID below.
// 2. Project Settings > Script Properties: add SECRET (exact name, capitals) with a random value
//    from `openssl rand -hex 24`, then click "Save script properties".
// 3. Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone. Copy the URL.
// 4. In Vercel, set ANALYTICS_WEBHOOK_URL (the URL) and ANALYTICS_WEBHOOK_SECRET (same value
//    as SECRET), then redeploy.
// After editing this code, publish it with Deploy > Manage deployments > Edit > New version.
// The URL stays the same.
//
// Privacy: no IP addresses or personal details are sent. Visitor and conversation IDs are
// random strings made in the browser. Text cells start with ' so a question can never run
// as a spreadsheet formula.

const SHEET_ID = "YOUR_SHEET_ID"; // the ID in the sheet's URL, between /d/ and /edit

function doPost(e) {
  const secret = PropertiesService.getScriptProperties().getProperty("SECRET");
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: "bad request" });
  }
  if (!secret) return reply({ ok: false, error: "SECRET property is not set" });
  if (data.secret !== secret) {
    // Lengths only, never the password itself, to help spot a copy-paste mismatch.
    return reply({
      ok: false,
      error: "unauthorized",
      sentLength: String(data.secret || "").length,
      expectedLength: secret.length,
    });
  }

  try {
    const clip = (v, n) => String(v == null ? "" : v).slice(0, n);
    SpreadsheetApp.openById(SHEET_ID).getSheetByName("Log").appendRow([
      new Date().toISOString(),
      clip(data.visitorId, 40),
      clip(data.conversationId, 40),
      Number(data.turn) || "",
      clip(data.source, 10),
      "'" + clip(data.question, 2000),
      clip(data.replyType, 20),
      "'" + clip(data.answer, 5000),
      clip(data.stopReason, 20),
    ]);
  } catch (err) {
    return reply({ ok: false, error: "could not write to sheet: " + err.message });
  }
  return reply({ ok: true });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Run from the editor to check the password is saved: logs its length and first 4 characters.
function checkSecret() {
  const s = PropertiesService.getScriptProperties().getProperty("SECRET");
  Logger.log(s ? "length " + s.length + ", starts " + s.slice(0, 4) : "SECRET is not set");
}
