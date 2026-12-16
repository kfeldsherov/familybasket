


import { supabase } from "./supabase.js";

// ==========================================
// СЕМЕЙНАЯ КОРЗИНА — ОБЛАЧНАЯ ВЕРСИЯ
// ==========================================

const $ = id => document.getElementById(id);

const authSection = $("authSection");
const authEmail = $("authEmail");
const authPassword = $("authPassword");
const authMessage = $("authMessage");
const authLoginPanel = $("authLoginPanel");
const passwordResetPanel = $("passwordResetPanel");
const newPasswordInput = $("newPassword");
const confirmNewPasswordInput = $("confirmNewPassword");
const passwordResetMessage = $("passwordResetMessage");
let isPasswordRecoveryMode = false;

const appRoot = $("app");
const appSections = Array.from(appRoot.children).filter(el => el !== authSection);

const listsContainer = $("shoppingLists");
const familyMembers = $("familyMembers");
const inviteButton = $("inviteButton");
const profileButton = $("profileButton");

let currentUser = null;
let currentProfileName = "";
let activeFamilyId = null;
let families = [];
let shoppingLists = [];
let activeListId = null;
let realtimeChannel = null;
let initializedUserId = null;
let invitationProcessed = false;
let workspaceLoading = false;

const invitationToken = new URLSearchParams(location.search).get("invite");
const UNITS = ["шт", "кг", "г", "л", "мл", "уп", "пак", "бут"];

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

function showLoginPanel() {
    isPasswordRecoveryMode = false;
    authLoginPanel.style.display = "block";
    passwordResetPanel.style.display = "none";
    showApp(false);
}

function showPasswordResetPanel() {
    isPasswordRecoveryMode = true;
    showApp(false);
    authLoginPanel.style.display = "none";
    passwordResetPanel.style.display = "block";
    passwordResetMessage.textContent = "";
    newPasswordInput.value = "";
    confirmNewPasswordInput.value = "";
}

function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
}

function errorMessage(error) {
    console.error(error);
    alert(error?.message || "Произошла ошибка");
}

function normalizeProductName(value) {
    return String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("ru");
}

function makeButton(text, className, handler) {
    const button = element("button", text, className);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
}

// ------------------------------------------
// ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ
// ------------------------------------------

function updateProfileButton() {
    profileButton.textContent = "👤";
    profileButton.title = currentProfileName
        ? "Профиль: " + currentProfileName
        : "Мой профиль";
}

async function loadMyProfile() {
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", currentUser.id)
        .maybeSingle();

    if (error) {
        console.error("Ошибка загрузки профиля:", error);
        return;
    }

    currentProfileName = data?.full_name?.trim() || "";
    updateProfileButton();

    if (!currentProfileName) {
        await editProfileName();
    }
}

async function editProfileName() {
    const name = prompt(
        "Как вас называть? Укажите только имя:",
        currentProfileName
    );

    if (name === null) return;

    const cleanName = name.trim().replace(/\s+/g, " ");

    if (!cleanName) {
        alert("Имя не может быть пустым.");
        return;
    }

    if (cleanName.length > 40) {
        alert("Имя должно содержать не более 40 символов.");
        return;
    }

    const { error } = await supabase
        .from("profiles")
        .upsert({
            id: currentUser.id,
            full_name: cleanName
        }, {
            onConflict: "id"
        });

    if (error) {
        errorMessage(error);
        return;
    }

    currentProfileName = cleanName;
    updateProfileButton();

    if ($("familySection").classList.contains("active")) {
        await loadFamilyMembers();
    }

    alert("Имя сохранено!");
}

// ------------------------------------------
// НАВИГАЦИЯ
// ------------------------------------------

const pages = document.querySelectorAll(".page");
const navItems = document.querySelectorAll(".nav-item");

function openPage(pageId) {
    pages.forEach(page => page.classList.toggle("active", page.id === pageId));
    navItems.forEach(item => {
        item.classList.toggle("active", item.dataset.page === pageId);
    });

    if (pageId === "historySection") loadHistory();
    if (pageId === "catalogSection") loadCatalog();
    if (pageId === "familySection") loadFamilyMembers();
}

navItems.forEach(button => {
    button.addEventListener("click", () => openPage(button.dataset.page));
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
            emailRedirectTo: location.origin + location.pathname +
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

    const { data, error } = await supabase.auth.signInWithPassword({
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
// ВОССТАНОВЛЕНИЕ ПАРОЛЯ
// ------------------------------------------

$("forgotPasswordButton").addEventListener("click", async () => {
    const email = authEmail.value.trim();

    if (!email) {
        message("Сначала введите адрес электронной почты.");
        authEmail.focus();
        return;
    }

    message("Отправляем письмо для восстановления...");

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + location.pathname
    });

    if (error) {
        message("Не удалось отправить письмо: " + error.message);
        return;
    }

    message("Если аккаунт с таким адресом существует, на почту отправлена ссылка для восстановления пароля. Проверьте также папку «Спам».");
});

$("backToLoginButton").addEventListener("click", () => {
    showLoginPanel();
    passwordResetMessage.textContent = "";
});

$("saveNewPasswordButton").addEventListener("click", async () => {
    const password = newPasswordInput.value;
    const confirmation = confirmNewPasswordInput.value;

    if (password.length < 6) {
        passwordResetMessage.textContent = "Пароль должен содержать не менее 6 символов.";
        return;
    }

    if (password !== confirmation) {
        passwordResetMessage.textContent = "Пароли не совпадают. Проверьте оба поля.";
        return;
    }

    passwordResetMessage.textContent = "Сохраняем новый пароль...";

    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
        passwordResetMessage.textContent = "Не удалось изменить пароль: " + error.message;
        return;
    }

    isPasswordRecoveryMode = false;
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
        console.error("Не удалось завершить сессию восстановления:", signOutError);
    }

    showLoginPanel();
    authPassword.value = "";
    message("Пароль успешно изменён. Теперь войдите с новым паролем.");
});

// ------------------------------------------
// ПРОФИЛЬ И ВЫХОД
// ------------------------------------------

profileButton.addEventListener("click", async () => {
    const edit = confirm(
        "Изменить имя профиля?\n\n" +
        "ОК — изменить имя.\n" +
        "Отмена — выйти из аккаунта."
    );

    if (edit) {
        await editProfileName();
        return;
    }

    if (confirm("Выйти из аккаунта?")) {
        const { error } = await supabase.auth.signOut();

        if (error) errorMessage(error);
    }
});

function resetApp() {
    currentUser = null;
    currentProfileName = "";
    initializedUserId = null;
    activeFamilyId = null;
    families = [];
    shoppingLists = [];
    activeListId = null;

    updateProfileButton();

    if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
    }

    showLoginPanel();
    message("");
}

// ------------------------------------------
// ИНИЦИАЛИЗАЦИЯ ПОЛЬЗОВАТЕЛЯ
// ------------------------------------------

async function initializeApp(user) {
    if (!user || initializedUserId === user.id) return;

    initializedUserId = user.id;
    currentUser = user;
    showApp(true);
    message("");

    await loadMyProfile();

    if (invitationToken && !invitationProcessed) {
        invitationProcessed = true;

        const { data, error } = await supabase.rpc(
            "accept_family_invitation",
            { p_token: invitationToken }
        );

        if (error) {
            alert("Не удалось принять приглашение: " + error.message);
        } else {
            activeFamilyId = data;
            history.replaceState({}, "", location.origin + location.pathname);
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

const createFamilyButton = element("button", "+ Создать семью", "primary-button");
createFamilyButton.type = "button";

familyToolbar.append(
    element("h2", "Активная семья"),
    familySelector,
    createFamilyButton
);

familySection.querySelector("h1").after(familyToolbar);

familySelector.addEventListener("change", async () => {
    activeFamilyId = familySelector.value || null;

    if (currentUser && activeFamilyId) {
        localStorage.setItem("familyBasketActive_" + currentUser.id, activeFamilyId);
    }

    activeListId = null;
    await loadWorkspace();
});

createFamilyButton.addEventListener("click", async () => {
    const name = prompt("Введите название семьи:");
    if (!name || !name.trim()) return;

    const { data, error } = await supabase.rpc("create_family", {
        p_name: name.trim()
    });

    if (error) {
        errorMessage(error);
        return;
    }

    activeFamilyId = data;
    localStorage.setItem("familyBasketActive_" + currentUser.id, data);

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

    const ids = [...new Set((memberships || []).map(item => item.family_id))];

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

    const savedFamily = localStorage.getItem("familyBasketActive_" + currentUser.id);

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
        localStorage.setItem("familyBasketActive_" + currentUser.id, activeFamilyId);
    }

    await loadWorkspace();
}

// ------------------------------------------
// УЧАСТНИКИ СЕМЬИ
// ------------------------------------------

async function loadFamilyMembers() {
    familyMembers.innerHTML = "";

    if (!activeFamilyId) {
        familyMembers.textContent = "Сначала создайте или выберите семью.";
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

    const members = data || [];

    familyMembers.appendChild(
        element("h2", "Участники: " + members.length)
    );

    if (!members.length) return;

    const memberIds = members.map(member => member.user_id);

    const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", memberIds);

    if (profilesError) {
        console.error("Не удалось загрузить имена участников:", profilesError);
    }

    const profileMap = new Map(
        (profiles || []).map(profile => [
            profile.id,
            profile.full_name
        ])
    );

    members.forEach(member => {
        const name = member.user_id === currentUser.id
            ? (currentProfileName || "Вы")
            : (profileMap.get(member.user_id)?.trim() || "Имя не указано");

        const card = element("div", undefined, "card");

        card.append(
            element("strong", name),
            element(
                "p",
                member.role === "admin"
                    ? "Администратор"
                    : "Участник"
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

    const { data: token, error } = await supabase.rpc("create_family_invitation", {
        p_family_id: activeFamilyId,
        p_expires_hours: 168
    });

    if (error) {
        errorMessage(error);
        return;
    }

    const link = location.origin + location.pathname + "?invite=" + encodeURIComponent(token);
    const invitationText = "Присоединяйся к нашей семье в Семейной корзине: " + link;

    if (navigator.share) {
        try {
            await navigator.share({
                title: "Приглашение в Семейную корзину",
                text: invitationText,
                url: link
            });
        } catch (e) {
            if (e.name !== "AbortError") prompt("Скопируйте ссылку:", link);
        }
    } else {
        prompt("Скопируйте ссылку для приглашения:", link);
    }
});

// ------------------------------------------
// ЗАГРУЗКА СПИСКОВ И ТОВАРОВ
// ------------------------------------------

async function loadWorkspace() {
    if (workspaceLoading) return;

    workspaceLoading = true;

    try {
        activeListId = null;

        if (realtimeChannel) {
            await supabase.removeChannel(realtimeChannel);
            realtimeChannel = null;
        }

        if (!activeFamilyId) {
            shoppingLists = [];
            renderLists();
            familyMembers.textContent = "Создайте первую семью, чтобы начать покупки.";
            return;
        }

        const { data, error } = await supabase
            .from("shopping_lists")
            .select("*")
            .eq("family_id", activeFamilyId)
            .eq("is_archived", false)
            .order("created_at", { ascending: false });

        if (error) throw error;

        shoppingLists = data || [];
        const listIds = shoppingLists.map(list => list.id);

        if (listIds.length) {
            const { data: items, error: itemsError } = await supabase
                .from("shopping_list_items")
                .select("*")
                .in("list_id", listIds)
                .order("created_at", { ascending: true });

            if (itemsError) throw itemsError;

            shoppingLists.forEach(list => {
                list.products = (items || []).filter(item => item.list_id === list.id);
            });
        } else {
            shoppingLists.forEach(list => {
                list.products = [];
            });
        }

        renderLists();
        loadFamilyMembers();

        realtimeChannel = supabase
            .channel("family-" + activeFamilyId)
            .on("postgres_changes", {
                event: "*",
                schema: "public",
                table: "shopping_lists",
                filter: "family_id=eq." + activeFamilyId
            }, () => loadWorkspace())
            .on("postgres_changes", {
                event: "*",
                schema: "public",
                table: "shopping_list_items"
            }, () => loadWorkspace())
            .subscribe();

    } catch (error) {
        errorMessage(error);
    } finally {
        workspaceLoading = false;
    }
}

// ------------------------------------------
// ОТОБРАЖЕНИЕ СПИСКОВ
// ------------------------------------------

function renderLists() {
    listsContainer.innerHTML = "";

    if (!activeFamilyId) {
        listsContainer.appendChild(element(
            "div",
            "Создайте семью или присоединитесь к существующей.",
            "card"
        ));
        return;
    }

    if (!shoppingLists.length) {
        listsContainer.appendChild(element(
            "div",
            "Пока нет списков. Создайте первый список покупок.",
            "card"
        ));
        return;
    }

    shoppingLists.forEach(list => {
        const card = element("div", undefined, "card");
        const products = list.products || [];
        const count = products.length;
        const bought = products.filter(item => item.is_purchased).length;

        card.append(
            element("h2", "🛒 " + list.name),
            element("p", "Товаров: " + count + " · Куплено: " + bought)
        );

        const openButton = makeButton(
            "Открыть список",
            "primary-button",
            () => openList(list.id)
        );

        const copyButton = makeButton(
            "Копировать список",
            "list-action-button copy-list-button",
            () => copyList(list.id)
        );

        const deleteButton = makeButton(
            "Удалить список",
            "list-action-button delete-list-button",
            async () => {
                if (!confirm("Удалить список и все его товары?")) return;

                const { error: itemsError } = await supabase
                    .from("shopping_list_items")
                    .delete()
                    .eq("list_id", list.id);

                if (itemsError) {
                    errorMessage(itemsError);
                    return;
                }

                const { error: listError } = await supabase
                    .from("shopping_lists")
                    .delete()
                    .eq("id", list.id);

                if (listError) {
                    errorMessage(listError);
                    return;
                }

                await loadWorkspace();
            }
        );

        card.append(openButton, copyButton, deleteButton);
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

    const { error } = await supabase.from("shopping_lists").insert({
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
// КОПИРОВАНИЕ СПИСКА
// ------------------------------------------

async function copyList(listId) {
    const sourceList = shoppingLists.find(item => item.id === listId);
    if (!sourceList) return;

    const suggestedName = sourceList.name + " — копия";
    const newName = prompt("Название нового списка:", suggestedName);

    if (!newName || !newName.trim()) return;

    const { data: newList, error: listError } = await supabase
        .from("shopping_lists")
        .insert({
            family_id: activeFamilyId,
            name: newName.trim(),
            created_by: currentUser.id
        })
        .select("id")
        .single();

    if (listError) {
        errorMessage(listError);
        return;
    }

    const sourceProducts = sourceList.products || [];

    if (sourceProducts.length) {
        const copiedProducts = sourceProducts.map(product => ({
            list_id: newList.id,
            product_id: product.product_id || null,
            product_name: product.product_name,
            quantity: product.quantity,
            unit: product.unit,
            is_purchased: false,
            added_by: currentUser.id
        }));

        const { error: itemsError } = await supabase
            .from("shopping_list_items")
            .insert(copiedProducts);

        if (itemsError) {
            await supabase.from("shopping_lists").delete().eq("id", newList.id);
            errorMessage(itemsError);
            return;
        }
    }

    await loadWorkspace();
    alert("Список успешно скопирован!");
}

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

    UNITS.forEach(unit => {
        const option = element("option", unit);
        option.value = unit;
        unitSelect.appendChild(option);
    });

    const addButton = element("button", "+ Добавить товар", "primary-button");
    addButton.type = "button";

    const itemsContainer = element("div");
    itemsContainer.id = "productItems";

    const backButton = element("button", "← Назад к спискам");
    backButton.type = "button";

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
        const name = nameInput.value.trim().replace(/\s+/g, " ");
        const quantity = Number(quantityInput.value);
        const unit = unitSelect.value;

        if (!name || !Number.isFinite(quantity) || quantity <= 0) {
            alert("Введите название и правильное количество.");
            return;
        }

        addButton.disabled = true;

        try {
            const { error } = await supabase.from("shopping_list_items").insert({
                list_id: listId,
                product_name: name,
                quantity,
                unit,
                added_by: currentUser.id
            });

            if (error) throw error;

            const catalogResult = await ensureCatalogProduct(name, unit);

            await loadWorkspace();
            openList(listId);

            if (!catalogResult.ok) {
                console.warn(
                    "Товар добавлен в список, но не в каталог:",
                    catalogResult.error
                );
            }
        } catch (error) {
            errorMessage(error);
        } finally {
            addButton.disabled = false;
        }
    };

    renderProducts(listId, itemsContainer);
}

// ------------------------------------------
// АВТОДОБАВЛЕНИЕ ТОВАРА В КАТАЛОГ
// ------------------------------------------

async function ensureCatalogProduct(name, unit) {
    if (!activeFamilyId) {
        return {
            ok: false,
            error: new Error("Не выбрана семья")
        };
    }

    const normalizedName = normalizeProductName(name);

    try {
        const { data, error } = await supabase
            .from("products")
            .select("id, name, unit, family_id")
            .or(`family_id.is.null,family_id.eq.${activeFamilyId}`);

        if (error) throw error;

        const exists = (data || []).some(product =>
            normalizeProductName(product.name) === normalizedName
        );

        if (exists) return { ok: true, added: false };

        const { error: insertError } = await supabase
            .from("products")
            .insert({
                family_id: activeFamilyId,
                name: name.trim(),
                unit
            });

        if (insertError) throw insertError;

        return { ok: true, added: true };

    } catch (error) {
        console.error("Не удалось добавить товар в каталог:", error);
        return { ok: false, error };
    }
}

// ------------------------------------------
// ОТОБРАЖЕНИЕ ТОВАРОВ
// ------------------------------------------

function renderProducts(listId, container) {
    const list = shoppingLists.find(item => item.id === listId);
    if (!list) return;

    // Сначала показываем некупленные товары,
    // затем все купленные товары внизу списка.
    const products = list.products || [];

    const sortedProducts = [
        ...products.filter(product => !product.is_purchased),
        ...products.filter(product => product.is_purchased)
    ];

    sortedProducts.forEach(product => {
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
                    purchased_at: purchased ? new Date().toISOString() : null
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
            product.product_name + " — " + product.quantity + " " + product.unit
        );

        if (product.is_purchased) {
            label.style.textDecoration = "line-through";
            label.style.opacity = "0.5";
        }

        const removeButton = element("button", "Удалить");
        removeButton.type = "button";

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

        row.append(checkbox, label, removeButton);
        container.appendChild(row);
    });
}

// ------------------------------------------
// КАТАЛОГ ПРОДУКТОВ
// ------------------------------------------

async function loadCatalog() {
    const container = $("productCategories");
    const searchInput = $("productSearch");

    if (!container || !searchInput) return;

    const search = searchInput.value.trim().toLocaleLowerCase("ru");
    container.innerHTML = "";

    let query = supabase
        .from("products")
        .select("id, name, unit, family_id, category_id");

    query = query.or(activeFamilyId
        ? `family_id.is.null,family_id.eq.${activeFamilyId}`
        : "family_id.is.null");

    const { data, error } = await query.order("name");

    if (error) {
        errorMessage(error);
        return;
    }

    const products = (data || []).filter(product =>
        String(product.name || "").toLocaleLowerCase("ru").includes(search)
    );

    if (!products.length) {
        container.appendChild(element("p", "Продукты не найдены."));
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

    if (!data || !data.length) {
        container.appendChild(element("p", "История покупок пока пуста."));
        return;
    }

    data.forEach(item => {
        const card = element("div", undefined, "card");

        const date = item.purchased_at
            ? new Date(item.purchased_at).toLocaleString("ru-RU")
            : "";

        card.append(
            element("strong", item.product_name),
            element("p", item.quantity + " " + item.unit),
            element("small", date)
        );

        container.appendChild(card);
    });
}

// ------------------------------------------
// АВТОМАТИЧЕСКАЯ ПРОВЕРКА СЕССИИ
// ------------------------------------------

supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
        showPasswordResetPanel();
        history.replaceState({}, "", location.origin + location.pathname);
        return;
    }

    if (event === "SIGNED_OUT") {
        resetApp();
        return;
    }

    if (isPasswordRecoveryMode) return;

    if (session?.user) {
        setTimeout(() => initializeApp(session.user), 0);
    }
});

(async function startApp() {
    const queryParams = new URLSearchParams(location.search);
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
    const recoveryLink =
        queryParams.get("type") === "recovery" ||
        queryParams.get("token_type") === "recovery" ||
        hashParams.get("type") === "recovery" ||
        hashParams.get("token_type") === "recovery";

    if (recoveryLink) {
        showPasswordResetPanel();
    } else {
        showLoginPanel();
    }

    const { data, error } = await supabase.auth.getSession();

    if (error) {
        if (isPasswordRecoveryMode) {
            passwordResetMessage.textContent = "Не удалось проверить ссылку восстановления: " + error.message;
        } else {
            message("Ошибка проверки авторизации: " + error.message);
        }
        return;
    }

    if (data.session?.user && !isPasswordRecoveryMode) {
        await initializeApp(data.session.user);
    }
})();
