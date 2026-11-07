
const CONTAINER_IMAGES = ["yellow", "orange", "red", "green", "brown", "blue", "black"];

const ITEM_BIN_DB = {

  latvia: {
    plastic:     { color: "yellow", name: "Yellow Container",           subtitle: "Plastic & Metal" },
    glass:       { color: "green",  name: "Green Container",            subtitle: "Glass" },
    paper:       { color: "blue",   name: "Blue Container",             subtitle: "Paper & Cardboard" },
    metal:       { color: "yellow", name: "Yellow Container",           subtitle: "Plastic & Metal" },
    textile:     { color: null,     name: "Textile Drop-off",           subtitle: "Clothing & Fabrics",           note: "Take to a textile collection point or charity shop." },
    electronics: { color: null,     name: "E-waste Collection",         subtitle: "Electronics",                  note: "Take to a certified e-waste recycling centre." },
    special:     { color: null,     name: "Hazardous Waste Point",      subtitle: "Batteries & Special Items",    note: "Take to a hazardous waste collection point." },
    wood:        { color: null,     name: "Bulky Waste Centre",         subtitle: "Wood & Large Items",           note: "Take to a local recycling or bulky waste centre." },
    general:     { color: "black",  name: "Mixed Waste Container",      subtitle: "Household Waste" },
    scrap:       { color: null,     name: "Scrap Metal Point",          subtitle: "Scrap Metal",                  note: "Take to a scrap metal (metāllūžņi) buyer or a recycling centre." }
  },

  germany: {
    plastic:     { color: "yellow", name: "Gelbe Tonne",                subtitle: "Plastic, Metal & Packaging" },
    glass:       { color: "green",  name: "Glascontainer",              subtitle: "Glass Bank",                   note: "Deposit at a public glass bank, sorted by colour." },
    paper:       { color: "blue",   name: "Altpapier Bin",              subtitle: "Paper & Cardboard" },
    metal:       { color: "yellow", name: "Gelbe Tonne",                subtitle: "Plastic, Metal & Packaging" },
    textile:     { color: null,     name: "Kleiderspende Container",    subtitle: "Clothing & Fabrics",           note: "Use a clothing donation (Kleiderspende) container." },
    electronics: { color: null,     name: "Wertstoffhof",               subtitle: "E-waste & Electronics",        note: "Take to your nearest Wertstoffhof (recycling centre)." },
    special:     { color: null,     name: "Schadstoffmobil",            subtitle: "Batteries & Chemicals",        note: "Take to a Schadstoffmobil collection point." },
    wood:        { color: null,     name: "Wertstoffhof",               subtitle: "Wood & Bulky Items",           note: "Take to your local Wertstoffhof." },
    general:     { color: "black",  name: "Restmülltonne",              subtitle: "Residual Waste" },
    scrap:       { color: null,     name: "Wertstoffhof",               subtitle: "Scrap Metal",                  note: "Take scrap metal to your local Wertstoffhof." }
  },

  uk: {
    plastic:     { color: "blue",   name: "Blue Bin",                   subtitle: "Mixed Recycling" },
    glass:       { color: "blue",   name: "Blue Bin",                   subtitle: "Mixed Recycling",              note: "Or use a bottle bank at your local supermarket." },
    paper:       { color: "blue",   name: "Blue Bin",                   subtitle: "Mixed Recycling" },
    metal:       { color: "blue",   name: "Blue Bin",                   subtitle: "Mixed Recycling" },
    textile:     { color: null,     name: "Charity / Textile Bank",     subtitle: "Clothing & Fabrics",           note: "Donate to a charity shop or textile drop-off bank." },
    electronics: { color: null,     name: "HWRC Drop-off",              subtitle: "Electronics",                  note: "Take to your local Household Waste Recycling Centre." },
    special:     { color: null,     name: "Battery Drop-off",           subtitle: "Batteries & Hazardous Waste",  note: "Batteries at supermarkets; chemicals to your local HWRC." },
    wood:        { color: "black",  name: "Black Bin / HWRC",           subtitle: "General Waste",                note: "Small wood in general waste; large pieces to the HWRC." },
    general:     { color: "black",  name: "Black Bin",                  subtitle: "General Waste" },
    scrap:       { color: null,     name: "HWRC Scrap Metal",           subtitle: "Scrap Metal",                  note: "Take to the scrap metal skip at your local HWRC." }
  },

  usa: {
    plastic:     { color: "blue",   name: "Blue Bin",                   subtitle: "Single-Stream Recycling" },
    glass:       { color: "blue",   name: "Blue Bin",                   subtitle: "Single-Stream Recycling",      note: "Some cities require a separate glass drop-off point." },
    paper:       { color: "blue",   name: "Blue Bin",                   subtitle: "Single-Stream Recycling" },
    metal:       { color: "blue",   name: "Blue Bin",                   subtitle: "Single-Stream Recycling" },
    textile:     { color: null,     name: "Donation / Textile Drop-off",subtitle: "Clothing & Fabrics",           note: "Donate to Goodwill, Salvation Army, or a textile recycler." },
    electronics: { color: "red",    name: "Red Bin / E-waste Event",    subtitle: "Hazardous & Small Electronics", note: "Or take to a certified e-waste collection event." },
    special:     { color: "red",    name: "Red Bin (HHW)",              subtitle: "Hazardous Household Waste",    note: "Batteries, paint & chemicals — take to an HHW event." },
    wood:        { color: "black",  name: "Black Bin / Bulky Pickup",   subtitle: "General Trash",                note: "Small pieces in trash; large wood via bulky-item pickup." },
    general:     { color: "black",  name: "Trash Bin",                  subtitle: "General Trash" },
    scrap:       { color: null,     name: "Scrap Metal Yard",           subtitle: "Scrap Metal",                  note: "Scrap yards accept iron and steel, and some pay for it." }
  },

  france: {
    plastic:     { color: "yellow", name: "Bac Jaune",                  subtitle: "Plastic, Metal & Cardboard" },
    glass:       { color: "green",  name: "Bac Vert",                   subtitle: "Glass" },
    paper:       { color: "yellow", name: "Bac Jaune",                  subtitle: "Plastic, Metal & Cardboard",  note: "Paper packaging goes here; also loose paper in most areas." },
    metal:       { color: "yellow", name: "Bac Jaune",                  subtitle: "Plastic, Metal & Cardboard" },
    textile:     { color: null,     name: "Le Relais / Tri Vestimentaire", subtitle: "Clothing & Fabrics",        note: "Use a Le Relais or Tri Vestimentaire textile container." },
    electronics: { color: null,     name: "Déchèterie",                 subtitle: "E-waste & Electronics",        note: "Take to your nearest déchèterie (recycling centre)." },
    special:     { color: null,     name: "Déchèterie",                 subtitle: "Batteries & Hazardous Waste",  note: "Batteries at supermarkets; chemicals to your déchèterie." },
    wood:        { color: null,     name: "Déchèterie",                 subtitle: "Wood & Bulky Items",           note: "Take large wood items to your local déchèterie." },
    general:     { color: "black",  name: "Ordures Ménagères",          subtitle: "Residual Waste" },
    scrap:       { color: null,     name: "Déchèterie",                 subtitle: "Scrap Metal",                  note: "Use the ferraille (scrap metal) skip at your déchèterie." }
  },

  sweden: {
    plastic:     { color: "yellow", name: "Yellow Bin",                 subtitle: "Plastic Packaging" },
    glass:       { color: "green",  name: "Glass Bank",                 subtitle: "Glass Packaging",              note: "Sort by colour at your nearest återvinningsstation." },
    paper:       { color: "blue",   name: "Blue Bin",                   subtitle: "Paper & Newspapers" },
    metal:       { color: "red",    name: "Red Bin",                    subtitle: "Metal Packaging" },
    textile:     { color: null,     name: "Textile Recycling",          subtitle: "Clothing & Fabrics",           note: "Use textile drop-off boxes at recycling stations." },
    electronics: { color: null,     name: "Återvinningsstation",        subtitle: "E-waste & Electronics",        note: "Take to your nearest återvinningsstation." },
    special:     { color: null,     name: "Farligt Avfall",             subtitle: "Batteries & Hazardous Waste",  note: "Take to a Farligt Avfall (dangerous waste) collection point." },
    wood:        { color: null,     name: "ÅVC (Recycling Centre)",     subtitle: "Wood & Bulky Items",           note: "Take to an ÅVC (Återvinningscentral)." },
    general:     { color: "black",  name: "Restavfall Bin",             subtitle: "Residual Waste" },
    scrap:       { color: null,     name: "ÅVC (Recycling Centre)",     subtitle: "Scrap Metal",                  note: "Use the skrot (scrap metal) container at an ÅVC." }
  },

  netherlands: {
    plastic:     { color: "yellow", name: "PMD Bin",                    subtitle: "Plastic, Metal & Drink Cartons" },
    glass:       { color: "green",  name: "Glasbak",                    subtitle: "Glass Bottles & Jars",         note: "Deposit at a public glasbak, sorted by colour." },
    paper:       { color: "blue",   name: "Papier Bin",                 subtitle: "Paper & Cardboard" },
    metal:       { color: "yellow", name: "PMD Bin",                    subtitle: "Plastic, Metal & Drink Cartons" },
    textile:     { color: null,     name: "Humana / Sympany Box",       subtitle: "Clothing & Fabrics",           note: "Use a Humana or Sympany textile drop-off container." },
    electronics: { color: null,     name: "Milieupark",                 subtitle: "E-waste & Electronics",        note: "Take to your local milieupark (waste centre)." },
    special:     { color: null,     name: "Milieupark / Battery Box",   subtitle: "Batteries & Hazardous Waste",  note: "Take to milieupark or use in-store battery collection boxes." },
    wood:        { color: null,     name: "Milieupark",                 subtitle: "Wood & Bulky Items",           note: "Take to your local milieupark." },
    general:     { color: "black",  name: "Restafval Bin",              subtitle: "Residual Waste" },
    scrap:       { color: null,     name: "Milieupark",                 subtitle: "Scrap Metal",                  note: "Take scrap metal to the oud ijzer container at your milieupark." }
  },

  japan: {
    plastic:     { color: "blue",   name: "Blue Bag (Shigen Gomi)",     subtitle: "Recyclable Resources",         note: "PET bottles only; other plastics go in the yellow bag." },
    glass:       { color: "blue",   name: "Blue Bag (Shigen Gomi)",     subtitle: "Recyclable Resources",         note: "Clean glass bottles — sort by colour if required locally." },
    paper:       { color: "blue",   name: "Blue Bag (Shigen Gomi)",     subtitle: "Recyclable Resources" },
    metal:       { color: "blue",   name: "Blue Bag (Shigen Gomi)",     subtitle: "Recyclable Resources",         note: "Aluminium & steel cans — clean and dry before bagging." },
    textile:     { color: null,     name: "Textile Drop-off",           subtitle: "Clothing & Fabrics",           note: "Clothing banks are common at supermarkets across Japan." },
    electronics: { color: "red",    name: "Red / Special Bag",          subtitle: "Small Electronics",            note: "Or use appliance take-back at electronics retailers." },
    special:     { color: "red",    name: "Red / Special Bag",          subtitle: "Batteries & Hazardous Items",  note: "Batteries returned to supermarkets or electronics stores." },
    wood:        { color: "green",  name: "Green Bag (Moeru Gomi)",     subtitle: "Burnable Waste",               note: "Small wood is burnable; large pieces go via bulky collection." },
    general:     { color: "yellow", name: "Yellow Bag (Moenai Gomi)",    subtitle: "Non-burnable Waste",          note: "Wrap broken glass in paper and mark it 'kiken' (danger). Bag colours vary by city." },
    scrap:       { color: null,     name: "Non-burnable / Bulky Pickup", subtitle: "Scrap Metal",                  note: "Small metal items go in non-burnable waste. Large items need bulky-waste pickup." }
  },

  australia: {
    plastic:     { color: "yellow", name: "Yellow Bin",                 subtitle: "Mixed Recycling" },
    glass:       { color: "blue",   name: "Blue / Purple Bin",          subtitle: "Glass Only",                   note: "Or yellow bin — check with your local council." },
    paper:       { color: "yellow", name: "Yellow Bin",                 subtitle: "Mixed Recycling" },
    metal:       { color: "yellow", name: "Yellow Bin",                 subtitle: "Mixed Recycling" },
    textile:     { color: null,     name: "Charity / Drop-off",         subtitle: "Clothing & Fabrics",           note: "Donate via Red Cross, St Vinnies, or textile recycling banks." },
    electronics: { color: null,     name: "E-waste Drop-off",           subtitle: "Electronics",                  note: "Use TechCollect, MobileMuster, or council e-waste events." },
    special:     { color: null,     name: "HHW Drop-off",               subtitle: "Batteries & Chemicals",        note: "Council hazardous household waste drop-off days." },
    wood:        { color: "red",    name: "Red Bin",                    subtitle: "General Waste",                note: "Small pieces in red bin; large wood via council pickup." },
    general:     { color: "red",    name: "Red Bin",                    subtitle: "General Waste" },
    scrap:       { color: null,     name: "Scrap Metal Drop-off",       subtitle: "Scrap Metal",                  note: "Take to the council transfer station or a scrap metal recycler." }
  },

  canada: {
    plastic:     { color: "blue",   name: "Blue Box / Bin",             subtitle: "Mixed Recycling" },
    glass:       { color: "blue",   name: "Blue Box / Bin",             subtitle: "Mixed Recycling",              note: "Some regions require separate glass — check locally." },
    paper:       { color: "blue",   name: "Blue Box / Bin",             subtitle: "Mixed Recycling" },
    metal:       { color: "blue",   name: "Blue Box / Bin",             subtitle: "Mixed Recycling" },
    textile:     { color: null,     name: "Donation / Textile Bank",    subtitle: "Clothing & Fabrics",           note: "Donate to Value Village, Goodwill, or a textile bank." },
    electronics: { color: null,     name: "E-waste Drop-off",           subtitle: "Electronics",                  note: "Use provincial e-waste programmes or retail take-back." },
    special:     { color: null,     name: "HHW Facility",               subtitle: "Batteries & Chemicals",        note: "Take to a municipal hazardous household waste facility." },
    wood:        { color: "black",  name: "Black / Gray Bin",           subtitle: "Garbage",                      note: "Small pieces in garbage; large wood via bulky-item pickup." },
    general:     { color: "black",  name: "Black / Gray Bin",           subtitle: "Garbage" },
    scrap:       { color: null,     name: "Scrap Metal Depot",          subtitle: "Scrap Metal",                  note: "Take to a municipal depot or a scrap metal recycler." }
  },

  spain: {
    plastic:     { color: "yellow", name: "Contenedor Amarillo",        subtitle: "Plastic, Metal & Packaging" },
    glass:       { color: "green",  name: "Contenedor Verde",           subtitle: "Glass" },
    paper:       { color: "blue",   name: "Contenedor Azul",            subtitle: "Paper & Cardboard" },
    metal:       { color: "yellow", name: "Contenedor Amarillo",        subtitle: "Plastic, Metal & Packaging" },
    textile:     { color: null,     name: "Contenedor de Ropa",         subtitle: "Clothing & Fabrics",           note: "Use a Roba Amiga or Humana textile drop-off container." },
    electronics: { color: null,     name: "Punto Limpio",               subtitle: "E-waste & Electronics",        note: "Take to a Punto Limpio (clean point) collection centre." },
    special:     { color: null,     name: "Punto Limpio",               subtitle: "Batteries & Hazardous Waste",  note: "Batteries at supermarkets; chemicals to Punto Limpio." },
    wood:        { color: null,     name: "Punto Limpio",               subtitle: "Wood & Bulky Items",           note: "Take large wood items to your local Punto Limpio." },
    general:     { color: "black",  name: "Contenedor de Resto",        subtitle: "Residual Waste",               note: "Usually a grey or dark-green container." },
    scrap:       { color: null,     name: "Punto Limpio",               subtitle: "Scrap Metal",                  note: "Take scrap metal to your local Punto Limpio." }
  },

  poland: {
    plastic:     { color: "yellow", name: "Yellow Container",           subtitle: "Plastic & Metal" },
    glass:       { color: "green",  name: "Green Container",            subtitle: "Glass" },
    paper:       { color: "blue",   name: "Blue Container",             subtitle: "Paper" },
    metal:       { color: "yellow", name: "Yellow Container",           subtitle: "Plastic & Metal" },
    textile:     { color: null,     name: "Textile Drop-off",           subtitle: "Clothing & Fabrics",           note: "Use textile collection containers near recycling stations." },
    electronics: { color: null,     name: "PSZOK",                      subtitle: "E-waste & Electronics",        note: "Take to a PSZOK (selective waste collection point)." },
    special:     { color: null,     name: "PSZOK",                      subtitle: "Batteries & Hazardous Waste",  note: "Batteries at shops; chemicals to your nearest PSZOK." },
    wood:        { color: null,     name: "PSZOK",                      subtitle: "Wood & Bulky Items",           note: "Take to a PSZOK (selective waste collection point)." },
    general:     { color: "black",  name: "Black Container",            subtitle: "Mixed Waste (Zmieszane)" },
    scrap:       { color: null,     name: "PSZOK",                      subtitle: "Scrap Metal",                  note: "Take scrap metal to a PSZOK (selective waste collection point)." }
  }

};

// ════════════════════════════════════════════════════════════
//  MATERIAL OVERRIDES  ·  MATERIAL_BIN_OVERRIDES[country][abbr]
//
//  Most materials just use their stream (materialGroups[..].bin in
//  main.js) → ITEM_BIN_DB[country][stream]. These entries cover the
//  cases where one country handles a specific material differently.
//  An override either points to another stream ({ stream, note })
//  or is a full bin entry ({ color, name, subtitle, note }).
// ════════════════════════════════════════════════════════════

const MATERIAL_BIN_OVERRIDES = {
  germany: {
    PS:  { stream: "plastic", note: "Polystyrene packaging (yogurt cups, trays, foam) belongs in the Gelbe Tonne." }
  },
  france: {
    PS:  { stream: "plastic", note: "Since 2023, all plastic packaging, polystyrene included, goes in the bac jaune." }
  },
  netherlands: {
    PS:  { stream: "plastic", note: "Polystyrene packaging is accepted in the PMD bin. Large foam blocks go to the milieupark." }
  },
  spain: {
    PS:  { stream: "plastic", note: "Polystyrene packaging trays and cups go in the contenedor amarillo." }
  },
  sweden: {
    PS:  { stream: "plastic", note: "Polystyrene packaging goes with plastic packaging (plastförpackningar)." }
  },
  japan: {
    PET:  { color: "blue",   name: "PET Bottle Collection",    subtitle: "PET Bottles Only",          note: "Remove the cap and label, rinse, and crush. Caps and labels go in plastic packaging." },
    HDPE: { color: "yellow", name: "Plastic Packaging (Pura)", subtitle: "Plastic Containers & Wrap", note: "Look for the プラ mark. Rinse before bagging." },
    PP:   { color: "yellow", name: "Plastic Packaging (Pura)", subtitle: "Plastic Containers & Wrap", note: "Look for the プラ mark. Rinse before bagging." },
    PS:   { color: "yellow", name: "Plastic Packaging (Pura)", subtitle: "Plastic Containers & Wrap", note: "Foam trays are collected with plastic packaging. Many supermarkets also take them back." },
    BB:   { stream: "wood",  note: "Bamboo counts as burnable waste (moeru gomi)." },
    RES:  { stream: "paper", note: "Flatten cardboard (danbōru) and tie it with string. Keep it separate from other paper." }
  },
  uk: {
    PS:  { stream: "general", note: "Polystyrene isn't collected at the kerbside. Some HWRCs take clean foam blocks." }
  },
  australia: {
    SL:  { stream: "glass", note: "Bottles and jars go in the yellow bin, or a purple glass bin where your council has one." }
  }
};

// ════════════════════════════════════════════════════════════
//  LOOKUP
// ════════════════════════════════════════════════════════════

// Finds the material object (from materialGroups in main.js) by name.
function findMaterial(group, materialName) {
  if (!materialName || typeof materialGroups === "undefined") return null;
  const list = materialGroups[group] || [];
  return list.find(m => m.name === materialName) || null;
}

// Works out the bin for item group + (optional) material in a country.
// Returns { entry, notes, isDifferent } or null.
function resolveBin(countryKey, group, material) {
  const country = ITEM_BIN_DB[countryKey];
  if (!country) return null;

  let entry = country[(material && material.bin) || group];
  const notes = [];

  const override = material && MATERIAL_BIN_OVERRIDES[countryKey]
    ? MATERIAL_BIN_OVERRIDES[countryKey][material.abbr]
    : null;

  if (override && override.stream) {
    entry = country[override.stream];
    if (override.note) notes.push(override.note);
  } else if (override) {
    entry = override;
  }

  if (!entry) return null;

  if (entry.note) notes.push(entry.note);
  if (material && material.binNote) notes.push(material.binNote);

  // Does this material go somewhere else than the item normally would?
  const itemDefault = country[group];
  const isDifferent = !!material && !!itemDefault &&
    (itemDefault.name !== entry.name || itemDefault.color !== entry.color);

  return { entry, notes, isDifferent };
}

// ════════════════════════════════════════════════════════════
//  RENDER
// ════════════════════════════════════════════════════════════

function renderBinResult(countryKey, group, materialName) {
  const result = document.getElementById("binResult");
  if (!result) return;

  if (!countryKey || !ITEM_BIN_DB[countryKey]) {
    result.innerHTML = `<p class="bin-prompt">Select your country above to see which bin to use for this item.</p>`;
    return;
  }

  const material = findMaterial(group, materialName);
  const resolved = resolveBin(countryKey, group, material);
  if (!resolved) {
    result.innerHTML = `<p class="bin-prompt">No bin data available for this item type in your country.</p>`;
    return;
  }

  const { entry, notes, isDifferent } = resolved;

  const imgHTML = CONTAINER_IMAGES.includes(entry.color)
    ? `<img src="images/${entry.color}container.png" alt="${entry.name}" class="bin-card-img">`
    : `<img src="images/donate-recycle.png" alt="Drop-off point" class="bin-card-img">`;

  const materialHTML = material
    ? `<div class="bin-card-material">For <strong>${material.name}</strong> (${material.abbr})</div>`
    : `<div class="bin-card-material bin-card-material-hint">Pick a material for an exact answer</div>`;

  const warnHTML = isDifferent
    ? `<div class="bin-card-warn">⚠ This material doesn't go where this item usually goes!</div>`
    : "";

  const noteHTML = notes.map(n => `<div class="bin-card-note">${n}</div>`).join("");

  result.innerHTML = `
    <div class="bin-card">
      ${materialHTML}
      ${imgHTML}
      <div class="bin-card-name">${entry.name}</div>
      <div class="bin-card-sub">${entry.subtitle}</div>
      ${warnHTML}
      ${noteHTML}
    </div>
  `;
}

function refreshBin() {
  const select = document.getElementById("binCountrySelect");
  if (!select) return;
  const group = window._currentItemGroup || "plastic";
  renderBinResult(select.value, group, window._currentMaterialName || null);
}

// ════════════════════════════════════════════════════════════
//  PUBLIC — called by item.js
// ════════════════════════════════════════════════════════════

// Called once the item data is loaded
function updateBinForGroup(group) {
  window._currentItemGroup = group;
  const select = document.getElementById("binCountrySelect");
  if (!select) return;
  const saved = localStorage.getItem("containers_country");
  if (saved && ITEM_BIN_DB[saved] && !select.value) {
    select.value = saved;
  }
  if (select.value) refreshBin();
}

// Called whenever the user picks a material card
function updateBinForMaterial(materialName) {
  window._currentMaterialName = materialName || null;
  refreshBin();
}

// ════════════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════════════

document.addEventListener("DOMContentLoaded", () => {
  const select = document.getElementById("binCountrySelect");
  if (!select) return;

  const result = document.getElementById("binResult");
  if (result) {
    result.innerHTML = `<p class="bin-prompt">Select your country above to see which bin to use for this item.</p>`;
  }

  // Restore saved country selection (shared with containers.html)
  const saved = localStorage.getItem("containers_country");
  if (saved && ITEM_BIN_DB[saved]) {
    select.value = saved;
  }

  select.addEventListener("change", () => {
    if (select.value) localStorage.setItem("containers_country", select.value);
    refreshBin();
  });
});
