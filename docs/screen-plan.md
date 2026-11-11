# Snap & Track: Screen-by-Screen Design Brief

Use this brief to generate UI designs. Each screen lists its purpose, layout from top to bottom, components, states, and interactions.

## Product summary

Snap & Track is a personal calorie and macro tracker for one user. The user takes a photo of a meal, AI estimates every food item with grams, calories, protein, carbs, fat, fiber, sugar, and sodium, and the user reviews, corrects, and logs it. Exact manual entry is always available. The app must feel fast, playful, and guilt-free.

## Platform and format

- Mobile-first Progressive Web App, installed to the phone home screen. Design at 390 x 844 (iPhone 14/15).
- Respect safe areas (notch, home indicator). Primary actions sit in the bottom thumb zone.
- Provide light and dark versions of each screen.

## Visual direction

- Mood: warm, food-friendly, playful but clean. Think "friendly coach", not "medical chart".
- Colors (light / dark):
  - Background: cream #FFF8F1 / near-black brown #15110E
  - Surface (cards): white #FFFFFF / #211B17
  - Secondary surface: #F3EBE3 / #322A24
  - Brand (primary actions, calorie ring): orange #E8590C / #FF8A3D
  - Protein: green #2F9E44 / #51CF66
  - Carbs: amber #F59F00 / #FCC419
  - Fat: pink #D6336C / #F06595
  - Muted text: #6F655D / #A99D93
  - Error: #C92A2A / #FF6B6B
- Typography: Geist (or a similar geometric sans). Heavy weight (800-900) for big numbers and titles; tabular figures for all numbers.
- Shape: large radii (cards 24px, buttons 16px, chips fully rounded). Soft shadows, no hard borders.
- Icons and emoji: friendly emoji used sparingly (📸 ✍️ 🍽️), simple line icons elsewhere.
- Motion: ring fill animation, a "pop" when a meal is logged, a scanning line over the photo during analysis, button press scale to 96%. All motion respects reduced-motion settings.
- Tone of copy: short, warm, never shaming. "120 kcal over" not "You failed your goal".

## Global navigation

Bottom tab bar with 4 tabs and a raised center camera button:

1. Today (home)
2. History
3. (Center) Camera button: large orange circle with camera icon
4. Insights
5. Me (profile and settings)

Hide the tab bar on the Camera, Analyzing, and Review screens.

---

## 1. Splash / loading

- Purpose: shown while the session loads (under 1 second).
- Layout: centered app icon (orange rounded square with a white ring and dot), app name "Snap & Track" below.
- State: subtle pulse on the icon.

## 2. Sign in (magic link)

- Purpose: single-user sign-in with no password.
- Layout:
  - Top 40%: playful illustration of a plate with a camera viewfinder frame around it.
  - Title "Snap & Track", subtitle "Photo in, macros out."
  - Card: label "Email", email input, primary button "Send magic link".
- States:
  - Sending: button shows spinner and "Sending…".
  - Sent: card replaced by a confirmation: envelope illustration, "Check you@email.com for a sign-in link. Open it on this device.", text link "Use a different email".
  - Error: red inline message under the button.

## 3. Onboarding: goal setup (first run only, 3 short steps)

A progress indicator (3 dots) at top, "Skip" link at top right, "Next" primary button at bottom.

- Step 1 "About you": sex (segmented control), age, height (cm / ft-in toggle), current weight (kg / lb toggle).
- Step 2 "Activity": four large selectable cards with emoji: Mostly sitting, Lightly active, Active, Very active.
- Step 3 "Your goal": three cards: Lose, Maintain, Gain. A pace slider for lose/gain (0.25 to 1 kg per week). Below, a summary card showing the calculated daily targets: calories (big number) and protein, carbs, fat in their colors, each editable with a pencil icon. Button "Let's eat".

## 4. Today (home dashboard)

- Purpose: see today's progress at a glance and log food fast.
- Layout top to bottom:
  - Header: date ("Wednesday, Nov 11") small and muted, title "Today" large. Right side: streak badge (🔥 12).
  - Hero card: large calorie ring (about 190px). Center of ring: big number of kcal left and label "kcal left" (or "kcal over" in pink when over). Under the ring, three macro bars side by side: Protein, Carbs, Fat, each showing "84/120g" and a colored fill. Under that, one muted line: "Fiber 18 g · Sugar 32 g · Sodium 1,450 mg".
  - Section "Meals": cards grouped by meal type (Breakfast, Lunch, Dinner, Snacks). Each meal card shows a square photo thumbnail on the left (or an emoji tile for manual entries), meal title (for example "Masala omelette & toast"), time and meal type in small caps, a macro line "P 32 · C 40 · F 18", and calories on the right in bold orange.
  - Empty meal type: a dashed "+ Add breakfast" row.
- Bottom fixed actions (above the tab bar or in place of the center button): primary pill "📸 Snap meal" and secondary pill "✍️ Type it".
- States:
  - Empty day: friendly illustration with "Nothing logged yet. Snap your first bite 📸".
  - Just logged: the ring animates and pops; a toast "Logged! 540 kcal" slides up with an "Undo" action.
  - Protein goal hit: small confetti burst and the protein bar glows.
- Interactions: tap a meal card to open Meal detail (screen 9). Swipe left on a meal card to reveal Delete and Duplicate.

## 5. Camera

- Purpose: capture a meal photo quickly.
- Layout: full-screen live camera view.
  - Top bar: close (X) left, flash toggle right.
  - Center: a soft rounded framing guide with hint text "Fit the whole plate in frame".
  - Small tip chip near the top: "Tip: include a fork or hand for scale".
  - Bottom bar: gallery thumbnail button (left), big round shutter button (center), barcode mode toggle (right).
- Barcode mode: framing guide becomes a wide rectangle with "Point at a barcode".
- After capture: brief freeze frame with "Use photo" and "Retake" buttons.

## 6. Analyzing

- Purpose: keep the user entertained during the 3-15 second analysis.
- Layout: the captured photo fills the top 60% with rounded corners and a dark overlay. A glowing orange scan line moves up and down over the photo. Rotating playful lines in the center: "Sniffing the pixels…", "Counting every grain…", "Weighing it with my eyes…", "Consulting the snack oracle…".
- Below the photo: skeleton placeholders of 2-3 item cards.
- Error state: friendly message ("Couldn't read that one. Try again or add items by hand.") with buttons "Retry" and "Add by hand". A separate variant for "Free daily limit reached".
- No-food state: "No food spotted 🤔" with "Retake" and "Add by hand".

## 7. Review and edit meal (most important screen)

- Purpose: confirm or correct the AI estimate, then log it.
- Layout top to bottom:
  - Header: close (X) left, editable meal title center (AI suggests a fun title like "Sunday brunch plate"), nothing on the right.
  - Photo (collapsible, about 200px tall).
  - Totals card: four columns: kcal (orange, largest), protein, carbs, fat. If any item has low confidence, show a range under kcal: "420-560".
  - Meal type chips: Breakfast, Lunch, Dinner, Snack (one selected, auto-picked by time of day). Next to them a small time pill "12:40 PM" that opens a time picker.
  - Item cards, one per detected food:
    - Row 1: food name (editable inline), confidence badge on the right ("92% sure" in grey, "rough guess" in amber when below 50%, "exact" in green for manual items), trash icon.
    - Row 2: portion slider (0 to about 2.5x the estimate) plus an exact grams number field with "g" suffix. Optional quick buttons: ½x, 1x, 2x.
    - Row 3: "540 kcal · P 32 · C 40 · F 18" with a text link "Edit numbers".
    - Expanded state ("Edit numbers"): a 2-column grid of number fields: Calories, Protein, Carbs, Fat, Fiber, Sugar, Sodium. Editing any field marks the item "exact".
  - Dashed button "+ Add item by hand" (adds a blank card in expanded state).
  - Note card: label "Something the photo can't show?", text area with placeholder "cooked in 1 tbsp ghee, rice was 1 cup", secondary button "Re-analyze with note". A microphone icon in the text area for voice input.
- Bottom fixed: full-width primary button "Log it · 540 kcal".
- States: saving (button spinner), save error (inline red message), all items deleted (button disabled, hint "Add at least one item").

## 8. Manual add (Type it)

- Purpose: log food with no photo, fast or exact.
- Layout:
  - Search bar at top: "Search foods or scan a barcode" with a barcode icon.
  - Tabs under search: Recent, Favorites, My foods.
  - List rows: food name, default portion, kcal on the right, a "+" button to add instantly.
  - Bottom of list: "Can't find it? Create a custom food".
- Tapping a row opens a bottom sheet: food name, serving size selector (grams, cups, pieces), quantity stepper, live nutrition preview, "Add to meal" button.
- Added items then flow into the Review screen (7) with "exact" badges.

## 9. Meal detail

- Purpose: view or change a logged meal.
- Layout: large photo header with back button, meal title, time and type, totals card, list of items (read-only rows with grams and kcal), full nutrient table (all seven nutrients).
- Actions at the bottom: "Edit" (opens Review screen 7 pre-filled), "Log again today", "Save as favorite", and a destructive "Delete meal" text button with a confirmation dialog.

## 10. Custom food / barcode result

- Purpose: save a packaged or home food once and reuse it.
- Layout: form with name, brand (optional), serving size and unit, and nutrition per serving (all seven nutrients). For barcode results the fields are pre-filled from the product database, with the product photo at top and a "From Open Food Facts" label.
- Button "Save food". Option toggle "Values per 100 g / per serving".

## 11. History

- Purpose: browse past days.
- Layout:
  - Week strip at top (Mon-Sun) with a small ring under each day showing how full that day's calories were; tap to switch days. A calendar icon opens a month view.
  - Selected day summary: kcal vs goal, macro bars (compact).
  - Meal list for that day (same cards as Today).
- Month view: calendar grid where each day cell is tinted by how close it was to goal; streak days have a small flame.

## 12. Insights

- Purpose: show trends and patterns; motivate.
- Layout (scrolling cards):
  - Range toggle: 7 days, 30 days, 90 days.
  - Calories chart: daily bars with a dashed goal line.
  - Weight trend: line chart of weigh-ins with a smoothed trend line, and a "+ Log weight" button.
  - Macro split: stacked bar or donut showing average protein, carbs, fat percentages.
  - Pattern cards with an icon and one sentence each, for example "Protein runs low on weekdays", "Late dinners average 300 kcal more".
  - "Your real maintenance" card (after 3+ weeks of data): estimated maintenance calories from the user's own intake and weight trend.
  - Weekly recap card: best day, top 3 foods, a small collage of meal photos, and a "Share" button.

## 13. Log weight (bottom sheet)

- Large number input with kg/lb toggle, date picker defaulting to today, "Save" button. Shows last weigh-in and change since then in small text.

## 14. Me (profile and settings)

- Sections as grouped list rows:
  - Profile: name, email (read-only).
  - Goals: daily calories and macros (opens goal editor, same layout as onboarding step 3).
  - Units: metric / imperial.
  - Reminders: meal reminder times (toggle + time).
  - Data: Export CSV, Delete all data (destructive, with typed confirmation).
  - About: privacy note ("Photos are analyzed by Google Gemini on the free tier"), version.
  - Sign out.

## 15. "What can I eat?" (from Today or Insights)

- Purpose: suggest food that fits the remaining budget.
- Layout: remaining budget card at top ("You have 650 kcal, 45 g protein left"), then 3-5 suggestion cards with an emoji or photo, name, portion, and macros, each with "Log this". Optional buttons: "Use a fridge photo" and "Use a menu photo".

## System states (design once, reuse)

- Offline banner at top: "Offline. Meals will sync when you're back."
- Toasts: success (green check), undo (with action), error (red).
- Confirmation dialog: title, one line of text, Cancel + destructive action.
- Empty states for History, Insights (not enough data), Favorites.
- Loading skeletons for cards and charts.

## Accessibility requirements

- Text contrast at least 4.5:1, including muted text and numbers on colored fills.
- Touch targets at least 44 x 44 pt.
- Never use color alone: macro bars also have labels; confidence badges have text.
- Visible focus rings (orange outline) for keyboard use.

## Priority for first design pass

Design these first: 2 Sign in, 4 Today, 5 Camera, 6 Analyzing, 7 Review and edit, 8 Manual add. The rest can follow.

## Prompt to paste into ChatGPT

> Design high-fidelity mobile UI screens (390 x 844, light and dark mode) for a calorie tracking app called "Snap & Track", following the attached design brief exactly: colors, typography, components, and states. Start with screens 2, 4, 5, 6, 7 and 8. Show each screen as a separate phone mockup with realistic sample data (Indian and Western meals), and keep a consistent component style across all screens.
