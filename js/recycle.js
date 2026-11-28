/* diyImages (project.name → filename in images/) now lives in main.js, which loads first. */

document.addEventListener('DOMContentLoaded', () => {
    // tjanet dannie
    const params = new URLSearchParams(window.location.search);
    const itemName = params.get('item')?.toLowerCase() || localStorage.getItem('currentItem') || "plastic bottle";
    const itemData = itemDatabase[itemName];
    const selectedMatName = localStorage.getItem('selectedMaterial');

    if (!itemData) {
        console.error("Item not found in database");
        return;
    }

    // 2. dlja kartinki
    const mainImg = document.getElementById('itemImage'); 
    if (mainImg && itemData.image) {
        mainImg.src = itemData.image;
        mainImg.alt = itemName;
    }

    // 3. dlja filtertags
    const tagsEl = document.getElementById('filterTags');
    if (tagsEl) {
        // dlja abbreviation
        let material = null;
        if (itemData.group && selectedMatName) {
            material = materialGroups[itemData.group].find(m => m.name === selectedMatName);
        }

        // dlja yes/no otvetiv
        const userChoiceTag = localStorage.getItem('userChoiceTag') || null;

        // dlja tags aray tipo
        const tags = [
            itemName,
            material ? `${material.abbr} — ${material.name}` : null,
            userChoiceTag
        ].filter(Boolean);

        tagsEl.innerHTML = ''; 

        tags.forEach((t, i) => {
            const tag = document.createElement('span');
            tag.className = `filter-tag anim-item d${i+1}`;
            tag.innerHTML = `${t.toUpperCase()} <span class="rm">✕</span>`;
            
            tag.querySelector('.rm').addEventListener('click', () => {
                tag.style.opacity = '0';
                setTimeout(() => tag.remove(), 300);
            });
            
            tagsEl.appendChild(tag);
        });
    }

    // 4. dlja diy kartochek
    const cards = [
        document.getElementById('diy-0'),
        document.getElementById('diy-1'),
        document.getElementById('diy-2')
    ];

    if (itemData.diys) {
        itemData.diys.forEach((project, index) => {
            if (cards[index]) {
                const imgFile = diyImages[project.name];
                const imgTag = imgFile
                    ? `<img class="diy-card-img" src="images/${imgFile}" alt="${project.name}">`
                    : '';
                cards[index].innerHTML = `
                    <div class="card-clip">
                        <div class="idea-content">
                            <div class="idea-title">${project.name}</div>
                            <div class="idea-needs">${project.needs}</div>
                            <div class="idea-steps">
                                ${project.steps.map(step => `<div>${step}</div>`).join("")}
                            </div>
                        </div>
                    </div>
                    ${imgTag}
                `;
                cards[index].onclick = () => toggleCardImage(cards[index], cards);
            }
        });
    }

    // 5. calculjator
    const plusBtn    = document.getElementById('calcQtyPlus');
    const minusBtn   = document.getElementById('calcQtyMinus');
    const qtyDisplay = document.getElementById('calcQtyDisplay');
    let qty = 1;

    const updateStats = () => {
        document.getElementById('saveWater').innerText  = (qty * itemData.savings.water).toFixed(1);
        document.getElementById('saveEnergy').innerText = (qty * itemData.savings.energy).toFixed(1);
        document.getElementById('saveCO2').innerText    = (qty * itemData.savings.co2).toFixed(1);
    };

    if (plusBtn) {
        plusBtn.addEventListener('click', () => {
            qty++;
            if (qtyDisplay) qtyDisplay.innerText = qty;
            updateStats();
        });
    }
    if (minusBtn) {
        minusBtn.addEventListener('click', () => {
            if (qty > 1) { qty--; if (qtyDisplay) qtyDisplay.innerText = qty; updateStats(); }
        });
    }
    updateStats();
});

// modalnije funkcii
function showModal(project) {
    const modal = document.getElementById('diyModal');
    if (!modal) return;
    document.getElementById('modalTitle').innerText = project.name;
    document.getElementById('modalNeeds').innerText = project.needs;
    const stepsList = document.getElementById('modalSteps');
    stepsList.innerHTML = project.steps.map(s => `<li>${s}</li>`).join('');
    modal.style.display = "block";
}

function closeModal() {
    document.getElementById('diyModal').style.display = "none";
}

window.onclick = function(event) {
    const modal = document.getElementById('diyModal');
    if (event.target === modal) { modal.style.display = "none"; }
    };

/* ── Card image expand on click ─────────────────────────── */
function toggleCardImage(clickedCard, allCards) {
    const isExpanded = clickedCard.classList.contains('card-img-expanded');
    allCards.forEach(c => c && c.classList.remove('card-img-expanded', 'card-open'));
    if (!isExpanded) {
        clickedCard.classList.add('card-img-expanded');
        clickedCard.classList.add('card-open');
    }
}