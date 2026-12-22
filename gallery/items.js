// Written by tools/docs.mjs from tools/spec.mjs. Edit the spec, not this file.
const REPO = "brajesh31-dev/aquatank-ui";
const EVENTS = ["input","change","search","done","complete","confirm","undo"];
const ITEMS = [
 {
  "id": "switch",
  "name": "Switch",
  "tag": "aquatank-switch",
  "sub": "A goldfish is the thumb.",
  "html": "<aquatank-switch name=\"switch\" label=\"Lights\" lights checked></aquatank-switch>",
  "use": "<aquatank-switch name=\"notify\" label=\"Notifications\" checked></aquatank-switch>",
  "hint": "Tap it. This one works the lights for the page.",
  "prop": "checked",
  "buttons": [],
  "shape": 0.432,
  "width": 148,
  "mb": "0.4",
  "wire": "Read el.checked and listen for change. With a name it is sent in a form like a checkbox. Add the lights attribute only if it should switch the page between day and night."
 },
 {
  "id": "stepper",
  "name": "Stepper",
  "tag": "aquatank-stepper",
  "sub": "Count to six in fish.",
  "html": "<aquatank-stepper name=\"stepper\" value=\"3\" label=\"How many fish\"></aquatank-stepper>",
  "use": "<aquatank-stepper name=\"guests\" value=\"3\" unit=\"guests\" unit-one=\"guest\" label=\"How many guests\"></aquatank-stepper>",
  "hint": "Press plus or minus, or drag the bowl.",
  "prop": "value",
  "buttons": [],
  "shape": 1.127,
  "width": 300,
  "mb": "1.3",
  "wire": "Read el.value (a number) and listen for change. min and max stay within 0 to 6. Set unit and unit-one to change the word beside the number. It works in a form with a name."
 },
 {
  "id": "slider",
  "name": "Slider",
  "tag": "aquatank-slider",
  "sub": "Scrape the algae off to raise it.",
  "html": "<aquatank-slider name=\"slider\" value=\"64\" label=\"Clarity\"></aquatank-slider>",
  "use": "<aquatank-slider name=\"volume\" value=\"64\" label=\"Volume\"></aquatank-slider>",
  "hint": "Drag the magnet.",
  "prop": "value",
  "buttons": [],
  "shape": 0.163,
  "width": 344,
  "mb": "0.9",
  "wire": "Read el.value (a number). input fires while it moves and change when it is let go. It takes min, max and step, and works in a form with a name."
 },
 {
  "id": "search",
  "name": "Search",
  "tag": "aquatank-search",
  "sub": "The fish reads as you type.",
  "html": "<aquatank-search name=\"search\" placeholder=\"Type something\" label=\"Search\"></aquatank-search>",
  "use": "<aquatank-search name=\"q\" placeholder=\"Search\" label=\"Search the site\"></aquatank-search>",
  "hint": "Click in and type, then press Enter.",
  "prop": "value",
  "buttons": [],
  "shape": 0.161,
  "width": 360,
  "mb": "0.4",
  "wire": "Read el.value (a string). input fires on every letter and search fires on Enter; do the searching there. Enter does not submit a form."
 },
 {
  "id": "tabs",
  "name": "Tabs",
  "tag": "aquatank-tabs",
  "sub": "One fish, a bowl for each tab.",
  "html": "<aquatank-tabs name=\"tabs\" tabs=\"Kitchen,Study,Bedroom\" label=\"Room\"></aquatank-tabs>",
  "use": "<aquatank-tabs tabs=\"Day,Week,Month\" label=\"Range\"></aquatank-tabs>",
  "hint": "Pick a tab.",
  "prop": "value",
  "buttons": [],
  "shape": 0.36,
  "width": 378,
  "mb": "0.7",
  "wire": "List two or three names in the tabs attribute, separated by commas. Read el.value (counted from 0) or el.label, listen for change, and show the matching panel yourself."
 },
 {
  "id": "checkbox",
  "name": "Checkbox",
  "tag": "aquatank-checkbox",
  "sub": "Done jobs float.",
  "html": "<aquatank-checkbox name=\"checkbox\" checked>Change a third of the water</aquatank-checkbox>\n    <aquatank-checkbox>Rinse the filter</aquatank-checkbox>\n    <aquatank-checkbox>Turn the moss balls</aquatank-checkbox>",
  "use": "<aquatank-checkbox name=\"water\" checked>Change a third of the water</aquatank-checkbox>",
  "hint": "Tick it.",
  "prop": "checked",
  "buttons": [],
  "shape": 0.18,
  "width": 360,
  "mb": "0.2",
  "wire": "Put the label text inside the element. Read el.checked and listen for change. With a name it is sent in a form like a checkbox."
 },
 {
  "id": "button",
  "name": "Button",
  "tag": "aquatank-button",
  "sub": "Busy until the food is gone.",
  "html": "<aquatank-button name=\"button\">Feed the fish</aquatank-button>",
  "use": "<aquatank-button>Save</aquatank-button>",
  "hint": "Press it.",
  "prop": "busy",
  "buttons": [],
  "shape": 0.267,
  "width": 248,
  "mb": "0.7",
  "wire": "Put the button text inside the element and listen for click. Set el.busy = true while your work runs and false when it is over; done fires when the last flake is eaten. busy-label and done-label change the words."
 },
 {
  "id": "progress",
  "name": "Progress",
  "tag": "aquatank-progress",
  "sub": "A bowl that fills up.",
  "html": "<aquatank-progress name=\"progress\" value=\"0\" label=\"Filling the bowl\"></aquatank-progress>",
  "use": "<aquatank-progress value=\"0\" max=\"100\" label=\"Uploading\"></aquatank-progress>",
  "hint": "Fill it from the buttons. In your app, your code sets the value.",
  "prop": "value",
  "buttons": [
   [
    "Fill",
    "clearInterval(el.t); el.value = 0; el.t = setInterval(() => { el.value += 2; if (el.value >= 100) clearInterval(el.t); }, 150)"
   ],
   [
    "Half",
    "clearInterval(el.t); el.value = 50"
   ],
   [
    "Empty",
    "clearInterval(el.t); el.value = 0"
   ]
  ],
  "shape": 1,
  "width": 120,
  "mb": "0.8",
  "wire": "Set el.value as your work goes on (0 to max, which is 100 unless you set it). complete fires when the bowl is full. It draws no text, so show the number yourself."
 },
 {
  "id": "delete",
  "name": "Delete",
  "tag": "aquatank-delete",
  "sub": "Keep holding while it looks at you.",
  "html": "<aquatank-delete name=\"delete\"></aquatank-delete>",
  "use": "<aquatank-delete label=\"Hold to delete\" label-done=\"Deleted\"></aquatank-delete>",
  "hint": "Hold it down.",
  "prop": "gone",
  "buttons": [],
  "shape": 0.267,
  "width": 248,
  "mb": "0.9",
  "wire": "Listen for confirm, which fires once after a full 2.6 second hold, and do the deleting there. An Undo link appears under it afterwards and fires undo; leave about 60 pixels of room below for it. The label attributes change the words."
 }
];
