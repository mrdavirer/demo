const express = require('express');
const session = require('express-session');
const mysql = require('mysql2');
const path = require('path');

const app = express();

// Настройки
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({
    secret: 'secretkey',
    resave: false,
    saveUninitialized: false
}));

// ПОДКЛЮЧЕНИЕ К БД
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'mysql',
    database: 'pasrf'
});

db.connect((err) => {
    if (err) console.error('Ошибка подключения к БД:', err);
    else {
        console.log('Подключено к MySQL');
        
        // СОЗДАЕМ АДМИНА С ОБЫЧНЫМ ПАРОЛЕМ
        db.query("SELECT * FROM users WHERE login = 'Admin26'", (err, results) => {
            if (results.length === 0) {
                db.query(`INSERT INTO users (login, password, full_name, birth_date, phone, email, role) 
                          VALUES ('Admin26', 'Demo20', 'Администратор', '2000-01-01', '88000000000', 'admin@mail.ru', 'admin')`, 
                    (err) => {
                    if (err) console.log('Ошибка создания админа:', err);
                    else console.log('Админ создан: Admin26 / Demo20');
                });
            } else {
                console.log(' Админ уже существует');
            }
        });
    }
});

// ========== МАРШРУТЫ ==========

app.get('/', (req, res) => {
    res.redirect('/login');
});

// Регистрация
app.get('/register', (req, res) => {
    res.render('register', { error: null });
});

app.post('/register', (req, res) => {
    const { login, password, full_name, birth_date, phone, email } = req.body;
    
    const loginRegex = /^[a-zA-Z0-9]{6,}$/;
    if (!loginRegex.test(login)) {
        return res.render('register', { error: 'Логин: минимум 6 символов, только латиница и цифры' });
    }
    
    if (password.length < 8) {
        return res.render('register', { error: 'Пароль должен быть минимум 8 символов' });
    }
    
    db.query("SELECT * FROM users WHERE login = ?", [login], (err, results) => {
        if (results.length > 0) {
            return res.render('register', { error: 'Такой логин уже существует' });
        }
        
        // СОХРАНЯЕМ ПАРОЛЬ КАК ЕСТЬ (БЕЗ ХЕША)
        db.query(`INSERT INTO users (login, password, full_name, birth_date, phone, email, role) 
                  VALUES (?, ?, ?, ?, ?, ?, 'user')`,
            [login, password, full_name, birth_date, phone, email], (err) => {
            if (err) return res.render('register', { error: 'Ошибка при регистрации' });
            res.redirect('/login');
        });
    });
});

// Вход
app.get('/login', (req, res) => {
    res.render('login', { error: null });
});

app.post('/login', (req, res) => {
    const { login, password } = req.body;
    
    // ПРОВЕРЯЕМ ПАРОЛЬ КАК ОБЫЧНУЮ СТРОКУ
    db.query("SELECT * FROM users WHERE login = ? AND password = ?", [login, password], (err, results) => {
        if (results.length === 0) {
            return res.render('login', { error: 'Неверный логин или пароль' });
        }
        
        const user = results[0];
        req.session.user = user;
        
        if (user.role === 'admin') {
            res.redirect('/admin');
        } else {
            res.redirect('/dashboard');
        }
    });
});

// Личный кабинет
app.get('/dashboard', (req, res) => {
    if (!req.session.user) {
        return res.redirect('/login');
    }
    
    if (req.session.user.role === 'admin') {
        return res.redirect('/admin');
    }
    
    db.query("SELECT * FROM applications WHERE user_id = ? ORDER BY created_at DESC", 
        [req.session.user.id], (err, applications) => {
        
        db.query(`SELECT r.*, a.transport_type 
                  FROM reviews r 
                  JOIN applications a ON r.application_id = a.id 
                  WHERE r.user_id = ?`, 
            [req.session.user.id], (err, reviews) => {
            
            res.render('dashboard', { 
                user: req.session.user, 
                applications: applications, 
                reviews: reviews 
            });
        });
    });
});

// Новая заявка
app.get('/new-application', (req, res) => {
    if (!req.session.user || req.session.user.role === 'admin') {
        return res.redirect('/login');
    }
    res.render('new-app', { error: null });
});

app.post('/new-application', (req, res) => {
    const { transport_type, start_date, payment_method } = req.body;
    
    if (!transport_type || !start_date || !payment_method) {
        return res.render('new-app', { error: 'Заполните все поля' });
    }
    
    db.query(`INSERT INTO applications (user_id, transport_type, start_date, payment_method, status, created_at)
              VALUES (?, ?, ?, ?, 'Новая', NOW())`,
        [req.session.user.id, transport_type, start_date, payment_method], (err) => {
        if (err) return res.render('new-app', { error: 'Ошибка при создании заявки' });
        res.redirect('/dashboard');
    });
});

// Отзыв
app.post('/review', (req, res) => {
    const { application_id, comment } = req.body;
    
    db.query(`SELECT * FROM applications WHERE id = ? AND user_id = ? AND status = 'Обучение завершено'`, 
        [application_id, req.session.user.id], (err, results) => {
        
        if (results.length === 0) {
            return res.redirect('/dashboard');
        }
        
        db.query("INSERT INTO reviews (user_id, application_id, comment) VALUES (?, ?, ?)",
            [req.session.user.id, application_id, comment], (err) => {
            res.redirect('/dashboard');
        });
    });
});

// Админ панель
app.get('/admin', (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.redirect('/login');
    }
    
    let sql = `SELECT a.*, u.full_name, u.phone, u.email 
               FROM applications a 
               JOIN users u ON a.user_id = u.id`;
    
    if (req.query.status && req.query.status !== 'all') {
        sql += ` WHERE a.status = '${req.query.status}'`;
    }
    
    sql += ` ORDER BY a.created_at DESC`;
    
    db.query(sql, (err, applications) => {
        res.render('admin', { applications: applications, filter: req.query.status || 'all' });
    });
});

// Изменение статуса
app.post('/admin/update-status', (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.redirect('/login');
    }
    
    const { application_id, status } = req.body;
    
    db.query("UPDATE applications SET status = ? WHERE id = ?", 
        [status, application_id], (err) => {
        res.redirect('/admin');
    });
});

// Выход
app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

app.listen(3000, () => {
    console.log(' Сервер на http://localhost:3000');
});