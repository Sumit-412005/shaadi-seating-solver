# Demo Video: Script and Recording Guide

**Target: 2:40. The limit is three minutes.** Everything shown is the real app and the real AWS console. The narration has about 300 words, which fits at a calm speed.

## Before recording

### 1. Prepare a fresh event for each take

Leave the event "Wedding of Ananya and Kabir" as it is. Make a new event instead:

1. Open <https://main.d2q3x1flukypfm.amplifyapp.com> and sign in **before** recording. Never record the sign-in.
2. **New event**. Name: `Ananya & Kabir: Winter Wedding`. Date: 20 December 2026. **Create event**.
3. **Load the sample wedding**. After a few seconds, the overview shows 400 confirmed guests, 48 tables and "No seating plan yet".
4. Do one complete rehearsal with one event, then make a second event for the recording. The rehearsal also warms up the functions, so the optimization takes about 3 seconds instead of 7.

A failed take needs a new event, because the first plan of an event can be shown only once. The app has no button to delete events. Old takes do no harm, but do not show the list of events in the video.

### 2. Browser tabs, in this order

| Tab | Content |
| :--- | :--- |
| 1 | The app, at the overview of the fresh event |
| 2 | AWS console, region Mumbai: **Step Functions → State machines → `shaadi-seating-dev-optimization` → Executions** |
| 3 | AWS console: **Amplify → `shaadi-seating-dev-web` → branch `main`**, with the status "Deployed" |

### 3. Hide private information

The AWS console shows the **account number** in three places: the menu at the top right, the ARN in the details of an execution, and the address bar.

- Record the console with the browser in full screen (F11), so that the address bar is gone.
- Record or crop only the middle of the page: the list of executions and the graph. Cut off the top bar and the "Details" panel, or blur them in the editor.
- Do not open logs, the Cognito users, IAM or billing.
- Close other tabs, bookmarks, notifications and `.env.demo`.

### 4. Settings

1920 × 1080, browser zoom 110 to 125 percent, 30 frames per second, a quiet room, microphone close to you. OBS Studio and the Windows Snipping Tool can both record the screen. It is easiest to record the screen first and speak the text over it afterwards.

## Script

### Scene 1: The problem (0:00 to 0:20)

| | |
| :--- | :--- |
| **Screen** | Tab 1, overview. Move the mouse slowly over "400 confirmed", "48 tables" and "No seating plan yet". |
| **Narration** | "It is a winter wedding with four hundred guests. The grandparents need a warm table, away from the draught. Some guests use a wheelchair. And two uncles must never sit together. Who sits where? This is Shaadi Seating Solver." |
| **Caption** | 400 guests. 48 tables. One winter wedding. |

### Scene 2: The guests and the tables (0:20 to 0:50)

| Time | Screen | Narration |
| :--- | :--- | :--- |
| 0:20 | Click **Guests**. In the filter "All needs", choose **Wheelchair**. Point at the labels "Wheelchair", "Needs warmth" and "Conflict". | "The planner enters the guests with their needs: a wheelchair seat, a place in the warmth, family and friends, and people who must be kept apart." |
| 0:36 | Click **Tables**. Point at "Warm tables 14", "Draughty tables 12" and "Wheelchair seats 27". | "Every table has a zone. Only fourteen are warm, and far more guests would like them than there are seats." |

**Caption:** Needs, conflicts, and 14 warm tables

### Scene 3: Find the seats (0:50 to 1:25)

| Time | Screen | Narration |
| :--- | :--- | :--- |
| 0:50 | Click **Optimize**, then **Find seats for 400 guests**. Keep the running state in the picture. | "One click starts the optimization, in the cloud. The required rules are never broken. The wishes are met as far as possible." |
| 1:02 | The result appears. Scroll to **Valid: all 7 required rules are met**. | "Seconds later, all four hundred guests have a seat, and the server confirms all seven required rules." |
| 1:12 | Click **Seating plan**, then **Table 02**. Point at one reason in the panel on the right. | "Here is every table. And for every guest there is a reason: she needs warmth, and she sits with her family." |

**Caption:** 400 of 400 seated. All 7 required rules met.

If the first guest of the table does not fit the sentence, point at one who does, or say the reason that is on the screen.

### Scene 4: This runs on AWS (1:25 to 1:55)

| Time | Screen | Narration |
| :--- | :--- | :--- |
| 1:25 | Tab 2. Refresh the list. The newest execution is the job from scene 3, with the status **Succeeded**. Open it. | "This is the same job in AWS Step Functions." |
| 1:31 | The **graph view**, with the green steps. Follow them with the mouse. | "Lambda functions check whether a plan is possible, run the optimizer, store the plan in DynamoDB, and verify it again. If a step fails, it is repeated." |
| 1:45 | Tab 3: the app in Amplify, with the status "Deployed". | "Amplify hosts the app. Cognito signs the planner in, and API Gateway protects every request." |

**Caption:** Step Functions · Lambda · DynamoDB · Amplify · Cognito · API Gateway

### Scene 5: The last-minute family (1:55 to 2:25)

| Time | Screen | Narration |
| :--- | :--- | :--- |
| 1:55 | Tab 1, click **Late RSVPs**. At **Bhatia Family**, click **All coming**, then **Save 4 answers**. | "The evening before, the Bhatia family calls. All four are coming, and Anil needs a wheelchair seat." |
| 2:05 | Click **Re-optimize the seating**. | "We do not start again. We re-optimize." |
| 2:11 | The page moves to the result. Show **What changed** and the big percentage. | "The family sits together, and almost everybody else keeps their table. The planner sees exactly what changed." |
| 2:20 | Click **Use this plan**. | "One click, and the new plan is active." |

**Caption:** 4 new guests. Almost nobody moves.

In the rehearsals, 399 or 400 of 400 guests kept their table. Say the number only if it is on the screen.

### Scene 6: The end (2:25 to 2:40)

| | |
| :--- | :--- |
| **Screen** | Click **Overview**: 404 seated, 0 without a seat, "The seating plan is up to date". |
| **Narration** | "Four hundred and four guests, each with the right seat, and a planner who can sleep. Shaadi Seating Solver, built on AWS for Winter Hacks." |
| **Caption** | Shaadi Seating Solver · main.d2q3x1flukypfm.amplifyapp.com |

If waiting for a job takes longer than planned, speed up or cut only the waiting time, and show a small note such as "waiting time shortened".

## After recording

- [ ] Shorter than 3:00; best about 2:40.
- [ ] No account number, password, token or private email address in any frame. Pause the video at every console scene and check.
- [ ] The Step Functions execution and the graph are easy to read.
- [ ] The voice is clear, and the captions are correct.
- [ ] Uploaded to YouTube as **public** or **unlisted**, not private.
- [ ] The link opens in a private browser window without a sign-in.

**Suggested title:** Shaadi Seating Solver: 400 wedding guests, one click, built on AWS

**Suggested description:** A seating planner for large winter weddings. It respects warm seating, wheelchairs and conflicts, and adapts the plan when a family answers late. Built with React, Node.js, AWS Step Functions, Lambda, DynamoDB, API Gateway, Cognito and Amplify for Winter Hacks 2026. Code: https://github.com/Sumit-412005/shaadi-seating-solver
