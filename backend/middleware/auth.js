// Simple authentication middleware
const auth = {
    // Middleware to check if user is authenticated
    requireAuth: (req, res, next) => {
        if (req.session && req.session.authenticated) {
            return next();
        } else {
            res.redirect('/login');
        }
    },
    
    // Simple login check (you can replace this with your actual user validation)
    login: (req, res) => {
        const { username, password } = req.body;
        
        // Simple hardcoded credentials (replace with your actual user validation)
        if (username === 'admin' && password === 'admin123') {
            req.session.authenticated = true;
            req.session.user = { username };
            res.redirect('/');
        } else {
            res.redirect('/login?error=1');
        }
    },
    
    // Logout handler
    logout: (req, res) => {
        req.session.destroy();
        res.redirect('/login');
    }
};

module.exports = auth;
