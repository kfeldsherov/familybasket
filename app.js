
import { supabase } from "./supabase.js";

// ==========================================
// СЕМЕЙНАЯ КОРЗИНА — ОБЛАЧНАЯ ВЕРСИЯ
// ==========================================

const $ = id => document.getElementById(id);

const authSection = $("authSection");
const authEmail = $("authEmail");
const authPassword = $("authPassword");
const authMessage = $("authMessage");
const appRoot = $("app");

const appSections = Array.from(appRoot.children)
    .filter(el => el !== authSection);

const listsContainer = $("shoppingLists");
const familyMembers = $("familyMembers");
const inviteButton = $("inviteButton");
const profileButton = $("profileButton");

let currentUser = null;
let activeFamilyId = null;
let families = [];
let shoppingLists = [];
let activeListId = null;
let realtimeChannel = null;
let initializedUserId = null;
let invitationProcessed = false;

const invitationToken =
    new URLSearchParams(location.search).get("invite");

// ------------------------------------------
// ОБЩИЕ ФУНКЦИИ
// ------------------------------------------

function message(text) {
    authMessage.textContent = text || "";
}

function showApp(loggedIn) {
    authSection.style.display = loggedIn ? "none" : "block";

    appSections.forEach(el => {
        el.style.display = loggedIn ? "" : "none";
    });
}

function element(tag, text, className) {
    const el = document.createElement(tag);

    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;

    return el;
}

function errorMessage(error) {
    console.error(error);
    alert(error.message || "Произошла ошибка");
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// ------------------------------------------
// НАВИГАЦИЯ
// ------------------------------------------

const pages = document.querySelectorAll(".page");
const navItems = document.querySelectorAll(".nav-item");

function openPage(pageId) {
    pages.forEach(page => {
        page.classList.toggle("active", page.id === pageId);
    });

    navItems.forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.page === pageId
        );
    });

    if (pageId === "historySection") loadHistory();
    if (pageId === "catalogSection") loadCatalog();
    if (pageId === "familySection") loadFamilyMembers();
}

navItems.forEach(button => {
    button.addEventListener("click", () => {
        openPage(button.dataset.page);
    });
});

// ------------------------------------------
// РЕГИСТРАЦИЯ
// ------------------------------------------

$("registerButton").addEventListener("click", async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value;

    if (!email || password.length < 6) {
        message("Введите e-mail и пароль минимум из 6 символов.");
        return;
    }

    message("Создаём аккаунт...");

    const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
            emailRedirectTo:
                location.origin + location.pathname +
                (invitationToken ? "?invite=" + invitationToken : "")
        }
    });

    if (error) {
        message(error.message);
        return;
    }

    if (data.session) {
        message("Регистрация успешна!");
        await initializeApp(data.session.user);
    } else {
        message("Проверьте почту и подтвердите регистрацию.");
    }
});

// ------------------------------------------
// ВХОД
// ------------------------------------------

$("loginButton").addEventListener("click", async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value;

    if (!email || !password) {
        message("Введите e-mail и пароль.");
        return;
    }

    message("Выполняется вход...");

    const { data, error } =
        await supabase.auth.signInWithPassword({
            email,
            password
        });

    if (error) {
        message(error.message);
        return;
    }

    message("Вы вошли!");
    await initializeApp(data.user);
});

// ------------------------------------------
// ВЫХОД
// ------------------------------------------

profileButton.addEventListener("click", async () => {
    if (!confirm("Выйти из аккаунта?")) return;

    const { error } = await supabase.auth.signOut();

    if (error) errorMessage(error);
});

function resetApp() {
    currentUser = null;
    initializedUserId = null;
    activeFamilyId = null;
    families = [];
    shoppingLists = [];
    activeListId = null;

    if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
    }

    showApp(false);
    message("");
}

// ------------------------------------------
// ИНИЦИАЛИЗАЦИЯ ПОЛЬЗОВАТЕЛЯ
// ------------------------------------------

async function initializeApp(user) {
    if (!user) return;

    if (initializedUserId === user.id) return;

    initializedUserId = user.id;
    currentUser = user;

    showApp(true);
    message("");

    // Принимаем приглашение, если пользователь
    // открыл ссылку с токеном
    if (invitationToken && !invitationProcessed) {
        invitationProcessed = true;

        const { data, error } = await supabase.rpc(
            "accept_family_invitation",
            { p_token: invitationToken }
        );

        if (error) {
            alert("Не удалось принять приглашение: " +
                error.message);
        } else {
            activeFamilyId = data;

            history.replaceState(
                {},
                "",
                location.origin + location.pathname
            );

            alert("Вы присоединились к семье!");
        }
    }

    await loadFamilies();

    openPage("shoppingSection");
}

// ------------------------------------------
// СЕМЬИ
// ------------------------------------------

const familySection = $("familySection");

const familyToolbar = element("div", undefined, "card");
const familySelector = element("select");
familySelector.id = "familySelector";

const createFamilyButton =
    element("button", "+ Создать семью", "primary-button");

familyToolbar.append(
    element("h2", "Активная семья"),
    familySelector,
    createFamilyButton
);

familySection.querySelector("h1").after(familyToolbar);

familySelector.addEventListener("change", async () => {
    activeFamilyId = familySelector.value || null;

    if (currentUser && activeFamilyId) {
        localStorage.setItem(
            "familyBasketActive_" + currentUser.id,
            activeFamilyId
        );
    }

    activeListId = null;
    await loadWorkspace();
});

createFamilyButton.addEventListener("click", async () => {
    const name = prompt("Введите название семьи:");

    if (!name || !name.trim()) return;

    const { data, error } = await supabase.rpc(
        "create_family",
        { p_name: name.trim() }
    );

    if (error) {
        errorMessage(error);
        return;
    }

    activeFamilyId = data;

    localStorage.setItem(
        "familyBasketActive_" + currentUser.id,
        data
    );

    await loadFamilies();

    alert("Семья успешно создана!");
});

async function loadFamilies() {
    const { data: memberships, error } = await supabase
        .from("family_members")
        .select("family_id, role")
        .eq("user_id", currentUser.id);

    if (error) {
        errorMessage(error);
        return;
    }

    const ids = [...new Set(
        (memberships || []).map(item => item.family_id)
    )];

    if (!ids.length) {
        families = [];
    } else {
        const { data, error: familyError } = await supabase
            .from("families")
            .select("id, name")
            .in("id", ids);

        if (familyError) {
            errorMessage(familyError);
            return;
        }

        families = data || [];
    }

    const savedFamily = localStorage.getItem(
        "familyBasketActive_" + currentUser.id
    );

    if (!families.some(f => f.id === activeFamilyId)) {
        activeFamilyId = families.some(f => f.id === savedFamily)
            ? savedFamily
            : families[0]?.id || null;
    }

    familySelector.innerHTML = "";

    families.forEach(family => {
        const option = element("option", family.name);
        option.value = family.id;
        familySelector.appendChild(option);
    });

    if (activeFamilyId) {
        familySelector.value = activeFamilyId;

        localStorage.setItem(
            "familyBasketActive_" + currentUser.id,
            activeFamilyId
        );
    }

    await loadWorkspace();
}

// ------------------------------------------
// УЧАСТНИКИ СЕМЬИ
// ------------------------------------------

async function loadFamilyMembers() {
    familyMembers.innerHTML = "";

    if (!activeFamilyId) {
        familyMembers.textContent =
            "Сначала создайте или выберите семью.";
        return;
    }

    const { data, error } = await supabase
        .from("family_members")
        .select("user_id, role, joined_at")
        .eq("family_id", activeFamilyId);

    if (error) {
        errorMessage(error);
        return;
    }

    const heading = element(
        "h2",
        "Участники: " + data.length
    );

    familyMembers.appendChild(heading);

    data.forEach(member => {
        const name = member.user_id === currentUser.id
            ? "Вы"
            : "Участник " + member.user_id.slice(0, 8);

        const card = element("div", undefined, "card");

        card.append(
            element("strong", name),
            element(
                "p",
                member.role === "admin" ? "Администратор" : "Участник"
            )
        );

        familyMembers.appendChild(card);
    });
}

// ------------------------------------------
// ПРИГЛАШЕНИЯ
// ------------------------------------------

inviteButton.addEventListener("click", async () => {
    if (!activeFamilyId) {
        alert("Сначала выберите семью.");
        return;
    }

    const { data: token, error } = await supabase.rpc(
        "create_family_invitation",
        {
            p_family_id: activeFamilyId,
            p_expires_hours: 168
        }
    );

    if (error) {
        errorMessage(error);
        return;
    }

    const link =
        location.origin + location.pathname +
        "?invite=" + encodeURIComponent(token);

    const invitationText =
        "Присоединяйся к нашей семье в Семейной корзине: " + link;

    if (navigator.share) {
        try {
            await navigator.share({
                title: "Приглашение в Семейную корзину",
                text: invitationText,
                url: link
            });
        } catch (e) {
            if (e.name !== "AbortError") {
                prompt("Скопируйте ссылку:", link);
            }
        }
    } else {
        prompt("Скопируйте ссылку для приглашения:", link);
    }
});

// ------------------------------------------
// ЗАГРУЗКА СПИСКОВ И ТОВАРОВ
// ------------------------------------------

async function loadWorkspace() {
    activeListId = null;

    if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
    }

    if (!activeFamilyId) {
        shoppingLists = [];
        renderLists();
        familyMembers.textContent =
            "Создайте первую семью, чтобы начать покупки.";
        return;
    }

    const { data, error } = await supabase
        .from("shopping_lists")
        .select("*")
        .eq("family_id", activeFamilyId)
        .eq("is_archived", false)
        .order("created_at", { ascending: false });

    if (error) {
        errorMessage(error);
        return;
    }

    shoppingLists = data || [];

    const listIds = shoppingLists.map(list => list.id);

    if (listIds.length) {
        const { data: items, error: itemsError } =
            await supabase
                .from("shopping_list_items")
                .select("*")
                .in("list_id", listIds)
                .order("created_at", { ascending: true });

        if (itemsError) {
            errorMessage(itemsError);
            return;
        }

        shoppingLists.forEach(list => {
            list.products = (items || []).filter(
                item => item.list_id === list.id
            );
        });
    } else {
        shoppingLists.forEach(list => {
            list.products = [];
        });
    }

    renderLists();
    loadFamilyMembers();

    // Подписка на изменения в семье.
    // Для работы Realtime таблицы должны быть
    // включены в публикацию supabase_realtime.
    realtimeChannel = supabase
        .channel("family-" + activeFamilyId)
        .on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: "shopping_lists",
                filter: "family_id=eq." + activeFamilyId
            },
            () => loadWorkspace()
        )
        .on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: "shopping_list_items"
            },
            () => loadWorkspace()
        )
        .subscribe();
}

// ------------------------------------------
// ОТОБРАЖЕНИЕ СПИСКОВ
// ------------------------------------------

function renderLists() {
    listsContainer.innerHTML = "";

    if (!activeFamilyId) {
        listsContainer.appendChild(
            element(
                "div",
                "Создайте семью или присоединитесь к существующей.",
                "card"
            )
        );
        return;
    }

    if (!shoppingLists.length) {
        listsContainer.appendChild(
            element(
                "div",
                "Пока нет списков. Создайте первый список покупок.",
                "card"
            )
        );
        return;
    }

    shoppingLists.forEach(list => {
        const card = element("div", undefined, "card");

        const count = (list.products || []).length;
        const bought = (list.products || []).filter(
            item => item.is_purchased
        ).length;

        card.append(
            element("h2", "🛒 " + list.name),
            element("p", "Товаров: " + count +
                " · Куплено: " + bought)
        );

        const openButton = element(
            "button",
            "Открыть список",
            "primary-button"
        );

        openButton.onclick = () => openList(list.id);

        const deleteButton = element("button", "Удалить список");

        deleteButton.onclick = async () => {
            if (!confirm("Удалить список и все его товары?")) return;

            const { error } = await supabase
                .from("shopping_lists")
                .delete()
                .eq("id", list.id);

            if (error) {
                errorMessage(error);
                return;
            }

            await loadWorkspace();
        };

        card.append(openButton, deleteButton);
        listsContainer.appendChild(card);
    });
}

// ------------------------------------------
// СОЗДАНИЕ СПИСКА
// ------------------------------------------

$("addListButton").addEventListener("click", async () => {
    if (!activeFamilyId) {
        alert("Сначала создайте или выберите семью.");
        return;
    }

    const name = prompt("Название списка:");

    if (!name || !name.trim()) return;

    const { error } = await supabase
        .from("shopping_lists")
        .insert({
            family_id: activeFamilyId,
            name: name.trim(),
            created_by: currentUser.id
        });

    if (error) {
        errorMessage(error);
        return;
    }

    await loadWorkspace();
});

// ------------------------------------------
// ОТКРЫТИЕ СПИСКА
// ------------------------------------------

async function openList(listId) {
    const list = shoppingLists.find(item => item.id === listId);
    if (!list) return;

    activeListId = listId;
    listsContainer.innerHTML = "";

    const card = element("div", undefined, "card");

    card.appendChild(element("h2", "🛒 " + list.name));

    const nameInput = element("input");
    nameInput.id = "newProductName";
    nameInput.placeholder = "Название продукта";

    const quantityInput = element("input");
    quantityInput.id = "newProductQuantity";
    quantityInput.type = "number";
    quantityInput.min = "0.01";
    quantityInput.step = "0.01";
    quantityInput.value = "1";
    quantityInput.placeholder = "Количество";

    const unitSelect = element("select");
    unitSelect.id = "newProductUnit";

    ["шт", "кг", "г", "л", "мл", "уп", "пак", "бут"].forEach(unit => {
        const option = element("option", unit);
        option.value = unit;
        unitSelect.appendChild(option);
    });

    const addButton = element(
        "button",
        "+ Добавить товар",
        "primary-button"
    );

    const itemsContainer = element("div");
    itemsContainer.id = "productItems";

    const backButton = element("button", "← Назад к спискам");

    card.append(
        nameInput,
        quantityInput,
        unitSelect,
        addButton,
        itemsContainer,
        backButton
    );

    listsContainer.appendChild(card);

    backButton.onclick = () => renderLists();

    addButton.onclick = async () => {
        const name = nameInput.value.trim();
        const quantity = Number(quantityInput.value);
        const unit = unitSelect.value;

        if (!name || !Number.isFinite(quantity) || quantity <= 0) {
            alert("Введите название и правильное количество.");
            return;
        }

        const { error } = await supabase
            .from("shopping_list_items")
            .insert({
                list_id: listId,
                product_name: name,
                quantity,
                unit,
                added_by: currentUser.id
            });

        if (error) {
            errorMessage(error);
            return;
        }

        await loadWorkspace();
        openList(listId);
    };

    renderProducts(listId, itemsContainer);
}

// ------------------------------------------
// ОТОБРАЖЕНИЕ ТОВАРОВ
// ------------------------------------------

function renderProducts(listId, container) {
    const list = shoppingLists.find(item => item.id === listId);

    if (!list) return;

    (list.products || []).forEach(product => {
        const row = element("div", undefined, "product-row");

        const checkbox = element("input");
        checkbox.type = "checkbox";
        checkbox.checked = !!product.is_purchased;

        checkbox.onchange = async () => {
            const purchased = checkbox.checked;

            const { error } = await supabase
                .from("shopping_list_items")
                .update({
                    is_purchased: purchased,
                    purchased_by: purchased ? currentUser.id : null,
                    purchased_at: purchased
                        ? new Date().toISOString()
                        : null
                })
                .eq("id", product.id);

            if (error) {
                errorMessage(error);
                return;
            }

            await loadWorkspace();
            openList(listId);
        };

        const label = element(
            "span",
            product.product_name + " — " +
            product.quantity + " " + product.unit
        );

        if (product.is_purchased) {
            label.style.textDecoration = "line-through";
            label.style.opacity = "0.5";
        }

        const removeButton = element("button", "Удалить");

        
removeButton.onclick = async () => {
    if (!confirm("Удалить этот товар?")) return;

    const { error } = await supabase
        .from("shopping_list_items")
        .delete()
        .eq("id", product.id);

    if (error) {
        errorMessage(error);
        return;
    }

    await loadWorkspace();
    openList(listId);
};

}

const { error } = await supabase
    .from("shopping_lists")
    .delete()
    .eq("id", list.id);

            if (error) {
                errorMessage(error);
                return;
            }

            await loadWorkspace();
            openList(listId);
        };

        row.append(checkbox, label, removeButton);
        container.appendChild(row);
    });
}

// ------------------------------------------
// КАТАЛОГ ПРОДУКТОВ
// ------------------------------------------

async function loadCatalog() {
    const container = $("productCategories");
    const search = $("productSearch").value.trim().toLowerCase();

    container.innerHTML = "";

    const { data, error } = await supabase
        .from("products")
        .select("id, name, unit, family_id, category_id")
        .or(activeFamilyId
            ? `family_id.is.null,family_id.eq.${activeFamilyId}`
            : "family_id.is.null")
        .order("name");

    if (error) {
        errorMessage(error);
        return;
    }

    const products = (data || []).filter(product =>
        product.name.toLowerCase().includes(search)
    );

    if (!products.length) {
        container.appendChild(
            element("p", "Продукты не найдены.")
        );
        return;
    }

    products.forEach(product => {
        const row = element("div", undefined, "card");

        row.append(
            element("strong", product.name),
            element("p", "Единица: " + product.unit)
        );

        container.appendChild(row);
    });
}

$("productSearch").addEventListener("input", loadCatalog);

// ------------------------------------------
// ИСТОРИЯ ПОКУПОК
// ------------------------------------------

async function loadHistory() {
    const container = $("purchaseHistory");
    container.innerHTML = "";

    if (!activeFamilyId) {
        container.textContent = "Сначала выберите семью.";
        return;
    }

    const { data, error } = await supabase
        .from("purchase_history")
        .select("*")
        .eq("family_id", activeFamilyId)
        .order("purchased_at", { ascending: false })
        .limit(100);

    if (error) {
        errorMessage(error);
        return;
    }

    if (!data.length) {
        container.appendChild(
            element("p", "История покупок пока пуста.")
        );
        return;
    }

    data.forEach(item => {
        const card = element("div", undefined, "card");

        const date = item.purchased_at
            ? new Date(item.purchased_at).toLocaleString("ru-RU")
            : "";

        card.append(
            element("strong", item.product_name),
            element(
                "p",
                item.quantity + " " + item.unit
            ),
            element("small", date)
        );

        container.appendChild(card);
    });
}

// ------------------------------------------
// АВТОМАТИЧЕСКАЯ ПРОВЕРКА СЕССИИ
// ------------------------------------------

supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
        resetApp();
        return;
    }

    if (session?.user) {
        setTimeout(() => {
            initializeApp(session.user);
        }, 0);
    }
});

(async function startApp() {
    showApp(false);

    const { data, error } = await supabase.auth.getSession();

    if (error) {
        message("Ошибка проверки авторизации: " + error.message);
        return;
    }

    if (data.session?.user) {
        await initializeApp(data.session.user);
    }
})();
