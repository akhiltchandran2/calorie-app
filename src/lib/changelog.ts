// What changed in Snap & Track, newest first. Shown in Me > What's new.
// Add an entry at the top with each release.

export type ChangelogEntry = { date: string; title: string; items: string[] };

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-12-27",
    title: "What pushes you over",
    items: [
      "A new card in your week's insights shows what pushes a day over budget, from the last four weeks.",
      "Average by weekday: one bar per weekday against your budget line, with how many of those days went over, like 3/4 on Saturdays.",
      "Each meal, usual day vs over day: breakfast, lunch, dinner and snacks on the days you stay within budget, next to the days you go over, so you can see which meal grows the most.",
      "A line on top sums it up, such as 'Snacks add the most: 309 kcal more on the days you go over. Saturdays go over most often, 3 of 4.'",
      "Over means more than 5% past your calorie budget, the same rule the rest of the app uses. Today isn't counted until it's over. The bars grow in when the card opens, unless Animations is off.",
    ],
  },
  {
    date: "2026-12-27",
    title: "Afternoon protein nudge",
    items: [
      "At 4 PM you get a notification with how much protein is still to go, like '58 g protein to go', and one food that fits the calories you have left, such as grilled chicken, 150 g for 46 g.",
      "It picks from your saved meals first, then from a short list of high-protein foods. It stays quiet if you've already met your protein goal, or if nothing is logged yet, since the meal reminders cover that.",
      "Change the time or turn it off in Me > Your day > Meal reminders, under Protein nudge. It follows the main Meal reminders switch.",
      "If reminders are on but this phone has lost its notification setup, Meal reminders now says so and offers Turn on here. If notifications are already allowed, the app sets this up again by itself when you open it.",
      "The reminder times shown in Me now list only your meal times.",
    ],
  },
  {
    date: "2026-12-26",
    title: "Sleep from Apple Health",
    items: [
      "Snap & Track can now keep last night's sleep from Apple Health. It shows as a Sleep row on the Activity card, and as 'slept 7h 20m' on the Activity tile in Vivid and Raw.",
      "Sleep is kept on the day you woke up. Sleep from your Watch and iPhone that overlaps is counted once, and time in bed or awake isn't counted.",
      "Running the sync again for the same night replaces the value instead of adding to it.",
      "The coach can use your sleep when it matters, such as for energy, cravings, caffeine or training days, and makes no medical claims.",
      "It needs the new version of the Sync to Snap & Track shortcut, which also reads Sleep. Your old shortcut keeps syncing steps and calories as before.",
    ],
  },
  {
    date: "2026-12-26",
    title: "Edits check themselves",
    items: [
      "Rename a food while editing a meal and the meal's title follows it. Change Warm rice water to Butter milk and the title becomes Butter milk. Two foods read as Rice and sambar, more as Rice, sambar and 2 more.",
      "A title you typed yourself stays as you wrote it. Clear the title to hand it back to the food names.",
      "A long automatic title is shortened to fit the top of the screen, keeping the count whole, like Chocolate syrup… and 2 more. A single long name ends in … when it doesn't fit, and tapping it still shows and edits the whole title.",
      "Stop typing a food's name for about a second and its calories and macros are checked by themselves, with no need to tap Estimate with AI. A food you've logged before with that exact name is used straight from your history, with no AI call.",
      "The check keeps your portion size, waits until the name has at least 3 letters, skips a name that hasn't changed, and drops an answer if you've typed again since. A small spinner sits at the end of the name while it checks, and a red retry arrow shows if it fails.",
      "If you typed a food's numbers by hand in Edit numbers, the automatic check leaves them alone.",
      "While you edit a food, the list under its name only offers your saved foods and known matches, and stays inside the card. Picking one wins over the automatic check. The Estimate with AI row is gone there, and Return checks the name straight away.",
    ],
  },
  {
    date: "2026-12-26",
    title: "Glow is retired",
    items: [
      "Glow is no longer one of the styles. Minimal, Raw, Vivid and Classic stay, so each style that's left can keep every feature and animation.",
      "If Glow was your style, the app now opens in Minimal. Your accent colour, light or dark mode and every other setting stay as they were.",
    ],
  },
  {
    date: "2026-12-26",
    title: "Me, sorted into categories",
    items: [
      "Me is now a short list of categories, like a phone's Settings: Your plan, Your day, Look and feel, AI, Connections and Your data, with Sign out at the bottom.",
      "Each row shows where it stands at a glance, such as your calories and plan, your reminder times, your fasting window, your style and mode, whether Apple Health is linked and whether your share link is on.",
      "Tap a row to open its category on that setting, and tap Me at the top to go back. Search settings at the top finds any setting by name, like haptics, dark mode or sync key.",
      "Nothing moved out of the app and nothing was reset: every setting keeps its saved value. Export and What's new still work straight from the list.",
      "Your profile is now one slim row: photo, email on one line, and a small pencil on the photo. Tap it to change or remove your photo.",
    ],
  },
  {
    date: "2026-12-26",
    title: "Vivid catches up with Minimal",
    items: [
      "Vivid now has the Apple Health sync button at the top when Health is linked. One tap runs your sync shortcut, the same as in Minimal.",
      "Small animations in Vivid: the day's content fades up in turn when you open a day, the big number and the calorie bar fill together, the green ring fills as its number counts, the protein, carbs and fat numbers count up, and this week's bars grow from the bottom.",
      "Logging a meal gives the calories card a small pop. Picking a day gives a light tap. All of these follow Animations in Me, and stay still when Reduce Motion is on in iOS.",
      "The streak is a chip you can tap for the full story, with frozen days shown as a snowflake.",
      "Meals has the day's score and a Share day button, and offers 'Same lunch as yesterday' style chips to log again in one tap.",
      "More nutrients opens fibre, sugar and sodium under your macros. The green ring now shows burned and net calories when you've burned some.",
      "If a day fails to load, Vivid shows a clear message with Retry instead of an empty day, and while it loads you see soft placeholders.",
      "Glow and Raw also get the Apple Health sync button and the 'same as yesterday' chips.",
      "In Glow and Raw the streak is now a small flame and number beside the date, so the header fits with the new button. Tap it for the full streak.",
      "If a day fails to load in Vivid, only the message and Retry show, so nothing reads as zero.",
      "The week's average now comes from the days its bars show, up to today, as in Minimal. Before, Vivid, Glow and Raw averaged the last 7 days, which could differ from the bars when the week started on a Monday or you looked at an older week.",
    ],
  },
  {
    date: "2026-12-25",
    title: "New style: Vivid",
    items: [
      "A new bright style, Vivid, in Me > Appearance > Style. A warm grey page, borderless rounded cards, and a few cards filled completely in orange, deep green or lime. Minimal, Glow, Raw and Classic stay as they are.",
      "Vivid has its own Today layout: a two-tone heading with the day and how much is left, day pills, and a calories card with a big light number, a segmented bar, your macros, and Snap and Type right under it.",
      "A deep green ring shows what's left and what you burned, and an orange card shows protein with a striped bar for what's still to go.",
      "This week shows as bars: past days striped, the day you're looking at solid orange. Tap a bar to open that day.",
      "Meals are cards with the photo, time, calories, share of your goal and a stacked macro bar. Drinks are small pills in the same timeline.",
      "Trackers are rounded tiles, with caffeine in lime, activity in green and insights in orange. Text on every colour stays dark or white for easy reading, in light and dark.",
      "Across the app, highlighted numbers like a meal's calories turn orange in Vivid.",
      "This week's bars now keep true heights, so a 1.4 thousand day looks clearly shorter than a 2.1 thousand one. The average beside it says it covers the last 7 days.",
      "Meal score badges in Vivid use a deeper orange so the number reads clearly on its pale background.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Raw, with softer lines",
    items: [
      "Raw keeps its layout, heavy type, square blocks and lime, but the thick black borders are gone. Blocks, cells, table rows and the day strip now use thin, quiet lines.",
      "Things you tap or type in, like buttons, fields and chips, keep a firmer grey edge, and selected days and chips still turn solid, so they stay easy to spot.",
      "The tab bar and the main button lost their hard offset shadow. In light and dark.",
      "The 20-cell calorie bar is now a row of small blocks under the number, filled in black (white in dark) as you eat, so it no longer runs into the lime Snap button.",
    ],
  },
  {
    date: "2026-12-25",
    title: "New style: Raw",
    items: [
      "A new brutalist style, Raw, in Me > Appearance > Style. Square blocks, 2px black rules, heavy type, monospace numbers and one acid-lime signal colour. Minimal, Glow and Classic stay as they are.",
      "Raw has its own Today layout: the calories left take most of the top block, with a 20-cell bar (each cell is 5% of your budget, striped when you go over), and Snap and Type sit right under the number.",
      "Macros read as a plain table of eaten, goal and left. The day's meals and drinks are a ledger in time order, with a total at the bottom.",
      "Trackers sit in a ruled two-column grid with one-tap water and repeat-drink buttons. Caffeine over the limit turns its whole cell red.",
      "Every other screen follows the style: buttons, chips, fields, sheets and the tab bar go square and ruled, in light and dark.",
      "Meal scores read as small ruled stamps, the coach is a solid square block that blinks while it thinks, and the History calendar is a ruled grid with today inverted.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Caffeine on the widget",
    items: [
      "The Calories Today widget now shows today's caffeine, drinks in meals included, in the medium and larger sizes. Going over the limit shows in red with a warning mark.",
      "The widget's data now also updates after you add or remove a drink, and each time you open the app.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Tea and coffee in meals count as caffeine",
    items: [
      "Tea, coffee, cola and energy drinks you log as part of a meal now count toward the day's caffeine, on the Caffeine card, the Glow tile, the coach's warning and what Claude reads. Meals you already logged count too.",
      "The amount follows the portion and the same estimates as the drink presets. A 150 ml chai is about 35 mg.",
      "Decaf and herbal teas don't count, and neither do foods like tea cake or coffee powder.",
      "If you also add the same kind of drink on the Caffeine card within 90 minutes of the meal, it's counted once.",
      "On the Caffeine card, these drinks say which meal they came from. Edit or delete the meal to change them.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Protein line fits an empty morning",
    items: [
      "Before your first meal, the protein line no longer says you're on pace. It just shows how much to aim for at each meal.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Vitamins tile with a number",
    items: [
      "In Glow, the Vitamins tile shows the nutrient you're furthest from today, like Iron at 40%, instead of a placeholder.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Easier to read Insights",
    items: [
      "Your week's averages are laid out label above number, with matching thousands separators.",
      "Sodium over its limit and fibre well under its aim now show in red, so the one to work on stands out.",
      "The protein goal and calorie trend now sit on their own lines.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Tiles with real numbers",
    items: [
      "In Glow, the This week tile shows your average calories a day, and Insights shows how this week compares with last week.",
    ],
  },
  {
    date: "2026-12-25",
    title: "No more empty Insights",
    items: [
      "In Glow, Insights now says what it needs, at least 2 logged days this week, instead of opening an empty sheet.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Calmer tracker cards",
    items: [
      "Water and caffeine no longer show a status before your first glass or drink, so a fresh morning doesn't say LOW.",
      "Status labels read in plain words, like On track or Getting high, instead of capitals.",
      "Sheets have a fine edge and a slightly darker backdrop, so they stand apart from the page in dark mode.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Coach starters fit the time",
    items: [
      "The questions the coach offers change with the time of day: planning the day in the morning, what to eat next later on, and a light dinner idea at night.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Steadier Today screen",
    items: [
      'Today no longer flashes a "Loading planned meals" line that then disappears and moves the page when you switch days.',
    ],
  },
  {
    date: "2026-12-25",
    title: "Clearer History calendar",
    items: [
      "The calendar now has a colour key for under, near and over your goal.",
      "Days with no meals no longer show an empty circle, so the days you logged stand out.",
      "Today is highlighted.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Easier coach chat",
    items: [
      "Your messages to the coach are easier to read in every style. In Glow, they were white on bright green.",
      "The same fix applies to the chosen portion and meal type when you adjust a logged meal.",
      "Once you're chatting, the coach's orb shrinks so the answers have more room.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Coach knows the time",
    items: [
      "The coach now knows your local time and day, so what it suggests fits the moment, like something light late in the evening.",
    ],
  },
  {
    date: "2026-12-25",
    title: "One-tap water and coffee in Glow",
    items: [
      "Glow's Water tile has a + button that adds a 250 ml glass straight away.",
      "The Caffeine tile's + button adds your last drink again, like your pre-gym coffee.",
    ],
  },
  {
    date: "2026-12-25",
    title: "No scrollbars under chip rows",
    items: [
      "Rows of chips you swipe sideways, like the meal type on the review screen, no longer show a scrollbar on a computer or iPad with a mouse.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Classic gets its colours back",
    items: [
      "In Classic, the camera button, the photo analysis steps, the weight chart line and the menu scan now show in orange. Some of them had no colour before.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Fasting in Glow",
    items: [
      "Glow's Fasting tile shows the time left to fast or to eat, with a bar, and appears only when the fasting window is on in Me.",
      "The fasting ring shows its centre properly again.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Buttons show when they're not ready",
    items: [
      "Buttons you can't press yet, like Save before you type a weight, now look faded in every style instead of looking ready.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Clearer meal score when you log",
    items: [
      "On the review screen, the meal score now uses two lines: the score and the calories left after this meal, then the reason. Nothing is cut off.",
      "The Cooked with and portion unit rows scroll without showing a scrollbar, and the portion buttons read ½×, 1× and 2×.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Glow details",
    items: [
      "Glow's calorie panel shows what you've eaten next to your target.",
      "Long meal names in the timeline wrap to two lines instead of being cut off.",
      "The Water and Caffeine sheets no longer repeat their title.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Softer lines",
    items: [
      "The line above the coach's text box, around its food suggestions and in the review screen is now a faint hairline instead of a hard white or black rule.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Sheets name themselves",
    items: [
      "When one sheet opens over another, like Add a drink over Caffeine, VoiceOver now reads the right title.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Calmer tab bar in Glow",
    items: [
      "In Glow, the camera is the one lit button in the tab bar, and the current tab is a quiet pill, so the two no longer compete.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Glow, tidied after a look",
    items: [
      "The Now marker in Glow's timeline no longer overlaps the first meal, and each dot lines up with its card.",
      "Now reads as plain text instead of small capitals.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Glow gets its own layout",
    items: [
      "Glow (Me > Appearance) now lays out the day differently, not just in new colours.",
      "A week rail at the top moves between days. The fuel line shows calories left, with one bar split by meal so you see where the day went.",
      "Protein, carbs and fat sit side by side as upright meters.",
      "Your day is a timeline: meals and caffeine at the time you had them, a Now marker, and the next meal waiting with Snap and Type.",
      "Water, caffeine, activity, fasting, vitamins, the week and insights are small tiles in one row. Tap one to open it.",
      "Minimal and Classic stay as they were.",
    ],
  },
  {
    date: "2026-12-25",
    title: "Swipe sheets away",
    items: ["Pull any sheet down by its top to close it, like in other iPhone apps."],
  },
  {
    date: "2026-12-24",
    title: "New look: Glow",
    items: [
      "A new style in Me > Appearance: Glow. It keeps the Minimal layout with a deep background, a soft glow of your accent colour, bolder numbers, cards with a fine edge and a lit main button.",
      "It works best in Dark mode, and every accent colour has a brighter Glow version. Minimal and Classic stay as they were.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Caffeine tracking",
    items: [
      "A new Caffeine card on Today adds up your coffee and tea against 400 mg a day, the limit the US FDA gives for most healthy adults.",
      "Pick a French press (set the tablespoons of ground coffee and the cups it made), filter coffee, espresso, instant, black tea, chai, green tea, cola, an energy drink or your own, and change the size and strength.",
      "Again repeats your last drink in one tap, like your pre-gym coffee.",
      "The coach warns you when you go over the limit and can tell you where your caffeine came from. It won't tell you to skip your evening coffee before the gym.",
      "Claude Duet can see each day's caffeine too.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Easier to read, no more zooming",
    items: [
      "Typing in any box, like changing a dish name or its numbers, no longer zooms the screen. Pinch to zoom still works.",
      "Small text across the app is a size bigger.",
      "Buttons respond straight away, without the tap delay or text selection on a long press.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Protein pace",
    items: [
      "Today shows whether your protein is on pace for the time of day, and about how much to have at each remaining meal to reach your goal.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Search your history, log what the coach suggests",
    items: [
      "When the coach suggests a food, it shows the portion, calories and protein with a Log it button that opens it ready to save.",
      "In History, search any food you've logged to see every time you had it, and tap one to open that day.",
      "History now sums up each month: days logged, your average calories and protein, and days near your goal.",
    ],
  },
  {
    date: "2026-12-23",
    title: "No more double meals",
    items: [
      "If the connection drops while a meal is saving and you tap Save again, it's logged once, not twice.",
      "A photo saved for later can't be logged twice either.",
    ],
  },
  {
    date: "2026-12-23",
    title: "Smoother refresh",
    items: [
      "Pull to refresh keeps spinning until your new numbers are in, instead of stopping while the screen is still loading.",
      "Start a fresh conversation with the coach with New chat.",
      "The coach's message box grows as you type, and Enter sends on a keyboard.",
    ],
  },
  {
    date: "2026-12-23",
    title: "What's new",
    items: ["This list of changes, in Me > What's new."],
  },
  {
    date: "2026-12-23",
    title: "Ask before you eat",
    items: [
      "Tap the meal score after a snap to ask the coach whether to eat all of it, cut the portion or swap something.",
      "On Bulk up, the calorie goal reads Target, and going up to 15% over no longer turns the ring red.",
      "Denser protein ideas on a bulk, ranked by protein.",
      "Switching days loads only that day, so it's quicker.",
      "Claude can see how each saved meal would score for your plan right now.",
      "Until you pick a plan, the score line reminds you to set one in Me.",
      "The week recap counts days under your target on a bulk.",
    ],
  },
  {
    date: "2026-12-23",
    title: "Coach and saved meals",
    items: [
      "Saved meals that fit what's left are ranked by their score for your plan.",
      "Kerala foods like idiyappam, puttu, pathiri, unniyappam and pazham pori count by the piece.",
      "The coach sees each meal's score and today's workouts, and offers a better swap for a meal that scores 5 or lower.",
      "Pull to refresh stays on the day you're viewing.",
      "A recovery screen replaces a blank page if something goes wrong.",
    ],
  },
  {
    date: "2026-12-23",
    title: "Your plan and meal scores",
    items: [
      "Pick a plan in Edit goals: Lose weight, Maintain or Bulk up.",
      "Every snapped meal gets a 1 to 10 score for your plan and the calories you have left, with the kcal left after it.",
      "Your plan, targets and meal scores are shared with Claude through the Snap & Track connector.",
    ],
  },
  {
    date: "2026-12-23",
    title: "Smoother logging",
    items: [
      "Adding or editing a meal opens on top of Today, so you keep your day and scroll position.",
      "The app opens without a connection.",
      "A quick double tap on Log it saves the meal only once.",
      "A day score next to Meals, and high-protein ideas when no saved meal fits.",
    ],
  },
  {
    date: "2026-12-23",
    title: "Food coach and ratings",
    items: [
      "A new coach that knows every food you've logged today. Tap a food to ask how it affects your plan.",
      "Every food gets a 1 to 10 rating against your goals.",
      "The camera photo matches exactly what you see on screen.",
      "Fixes for the keyboard closing while typing, wrong meals after a quick swipe, screen flashes, the app staying on yesterday overnight and analysis spinning forever.",
    ],
  },
  {
    date: "2026-12-23",
    title: "Shortcuts updated",
    items: ["The Snap a Meal, Log a Meal and Apple Health Shortcuts point to the new address."],
  },
  {
    date: "2026-12-21",
    title: "New home on Google Cloud",
    items: ["Snap & Track moved from Vercel to Google Cloud."],
  },
  {
    date: "2026-12-18",
    title: "Home Screen widget feed",
    items: [
      "Calorie totals for widgets, updated whenever a meal changes. No meal names or photos are included.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Apple Health from Today",
    items: ["Sync Apple Health straight from the Today header."],
  },
];
