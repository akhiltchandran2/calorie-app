# Design target (docs/design-target.webp)

Three phone screens: Today, Me, Camera. Match this look.

## Global
- Background warm off-white `#F6F4F2`; cards pure white, radius 20-24px, very soft shadow, no borders.
- Text near-black `#141414`; muted `#7A7672`. Heavy, tight headings (Today/Me titles ~34px, weight 800).
- Primary actions are near-black (`#1C1C1E`) with white text, not orange: "Add a meal" pill, center camera button, selected week day.
- Orange `#F26B1D` is an accent only: avatar letter circle, gauge fill, notification dot. Peach `#FDE8DC` tint behind the avatar and the active tab.
- Macro colors: protein green `#34C759`, carbs amber `#FFC107`, fat pink-red `#FF5A6E`.
- Dark mode: keep a matching dark palette (near-black background, `#1C1C1E` cards, white primary button with black text).

## Tab bar
Full-width white bar fixed at the bottom (not floating), safe-area padding. Left "Today", right "Me": icon above label. Active tab: peach rounded-square background, filled icon, dark label. Center: 64px near-black circle with white camera icon, raised slightly above the bar.

## Today
1. Header row: avatar circle (peach bg, orange letter, opens Me); right side round icon button with calendar icon (jumps back to today). No bell.
2. Muted date "Thu, Nov 12", then big "Today".
3. Week strip in a white card: weekday letter over a small hollow circle per day; selected day is a near-black rounded rectangle with white letter and filled white dot; days with meals show a filled dot.
4. Gauge: semicircle of thin ticks; ticks fill in orange from the left as calories are eaten (gradient, darker at the start), the rest light grey; a small dark triangle marker above the top center. Center: huge number (about 56px, weight 800, tabular) "1,635", "kcal left" below, then muted "Budget: 2,000 kcal".
5. Three white macro cards in a row: small ring top-left in the macro color, label, "19 / 120 g".
6. White row card "More nutrients" with a bar-chart icon and chevron; expands fiber, sugar, sodium.
7. Full-width near-black pill "+ Add a meal" (opens the capture menu).
8. Meals list below (cards with photo thumbnail, title, time, macro pills, kcal).

## Me
1. Title "Me", gear icon button on the right (opens goal editor).
2. Account card: orange avatar circle with letter, email (truncated), "Signed in", chevron.
3. Goal card: "Daily calorie goal", big "2,000 kcal", outlined "Edit goals" pill with pencil icon. A segmented bar split green/amber/pink by each macro's share of calories. Three columns: colored dot + name, grams big, "25% kcal" muted.
4. Section labels in small caps ("GOALS", "ABOUT", "ACCOUNT"), then white row cards: icon, title, subtitle, chevron. Goals: "Edit goals / Daily calories and macros". About: "Privacy" with the Gemini free-tier note. Account: Sign out (with confirm).

## Camera
Full-bleed live viewfinder. Top: frosted white circle close button (left), frosted circle flash button (right). Large white corner brackets framing the plate. Bottom: frosted circle gallery button (left), big white ring shutter (center), frosted circle flip-camera button (right). No Food/Plate toggle (not a real feature yet).

## Food tags (on the Review photo)
White rounded-rectangle tag: small food name on top, bold "320 kcal" below. A thin white leader line runs from the tag to a small white dot on the food (box center). Tags sit off to the side of the dot so they don't cover the food, and stay inside the photo.
