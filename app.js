import { supabase } from "./supabase.js";
const pages = document.querySelectorAll(".page");
const navItems = document.querySelectorAll(".nav-item");

const listsContainer = document.getElementById("shoppingLists");
const addListButton = document.getElementById("addListButton");

let shoppingLists = JSON.parse(
  localStorage.getItem("familyBasketLists") || "[]"
);

// Переключение разделов
navItems.forEach(button => {
  button.addEventListener("click", () => {
    const pageId = button.dataset.page;

    pages.forEach(page => {
      page.classList.toggle("active", page.id === pageId);
    });

    navItems.forEach(item => {
      item.classList.toggle("active", item === button);
    });
  });
});

// Сохранение списков
function saveLists() {
  localStorage.setItem(
    "familyBasketLists",
    JSON.stringify(shoppingLists)
  );
}

// Отображение списков
function renderLists() {
  listsContainer.innerHTML = "";

  if (shoppingLists.length === 0) {
    listsContainer.innerHTML = `
      <div class="card">
        <h2>Пока нет списков</h2>
        <p>Создайте свой первый список покупок.</p>
      </div>
    `;
    return;
  }

  shoppingLists.forEach((list, index) => {
    const card = document.createElement("div");
    card.className = "card";

    const title = document.createElement("h2");
    title.textContent = "🛒 " + list.name;

    const count = document.createElement("p");
    count.textContent = "Товаров: " + list.products.length;

    const openButton = document.createElement("button");
    openButton.textContent = "Открыть список";
    openButton.className = "primary-button";

    openButton.addEventListener("click", () => {
      openList(index);
    });

    card.append(title, count, openButton);
    listsContainer.appendChild(card);
  });
}

// Создание нового списка
addListButton.addEventListener("click", () => {
  const name = prompt("Название списка покупок:");

  if (!name || !name.trim()) return;

  shoppingLists.push({
    name: name.trim(),
    products: []
  });

  saveLists();
  renderLists();
});

// Открытие списка
function openList(index) {
  const list = shoppingLists[index];

  listsContainer.innerHTML = `
    <div class="card">
      <h2>${escapeHTML(list.name)}</h2>
      <input id="productName" placeholder="Название продукта">
      <input id="productQuantity" type="number" min="0.01"
        step="0.01" value="1" placeholder="Количество">

      <select id="productUnit">
        <option value="шт.">шт.</option>
        <option value="кг">кг</option>
        <option value="г">г</option>
        <option value="л">л</option>
        <option value="уп.">уп.</option>
      </select>

      <button id="saveProduct" class="primary-button">
        Добавить продукт
      </button>

      <div id="productItems"></div>

      <button id="backToLists">← Назад к спискам</button>
    </div>
  `;

  renderProducts(index);

  document.getElementById("saveProduct").onclick = () => {
    const name = document.getElementById("productName").value.trim();
    const quantity = Number(
      document.getElementById("productQuantity").value
    );
    const unit = document.getElementById("productUnit").value;

    if (!name || !Number.isFinite(quantity) || quantity <= 0) {
      alert("Введите продукт и правильное количество");
      return;
    }

    list.products.push({
      name,
      quantity,
      unit,
      bought: false
    });

    saveLists();
    openList(index);
  };

  document.getElementById("backToLists").onclick = renderLists;
}

// Отображение продуктов
function renderProducts(index) {
  const container = document.getElementById("productItems");
  const list = shoppingLists[index];

  list.products.forEach((product, productIndex) => {
    const row = document.createElement("div");
    row.className = "product-row";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = product.bought;

    checkbox.addEventListener("change", () => {
      product.bought = checkbox.checked;
      saveLists();
      openList(index);
    });

    const label = document.createElement("span");
    label.textContent =
      `${product.name} — ${product.quantity} ${product.unit}`;

    if (product.bought) {
      label.style.textDecoration = "line-through";
      label.style.opacity = "0.5";
    }

    const remove = document.createElement("button");
    remove.textContent = "Удалить";

    remove.onclick = () => {
      list.products.splice(productIndex, 1);
      saveLists();
      openList(index);
    };

    row.append(checkbox, label, remove);
    container.appendChild(row);
  });
}

// Безопасное отображение названий
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// Первоначальная загрузка
renderLists();
