const sql = require('mssql/msnodesqlv8');

function buildConnectionString() {
    if (process.env.DB_CONNECTION_STRING && process.env.DB_CONNECTION_STRING.trim()) {
        return process.env.DB_CONNECTION_STRING.trim();
    }

    const driver = process.env.DB_DRIVER || 'SQL Server';
    const server = process.env.DB_SERVER || '.\\SQLEXPRESS';
    const database = process.env.DB_DATABASE || 'Kare_Koku';
    const trusted = (process.env.DB_TRUSTED_CONNECTION || 'yes').toLowerCase() === 'yes';

    if (trusted) {
        return `Driver={${driver}};Server=${server};Database=${database};Trusted_Connection=yes;`;
    }

    const user = process.env.DB_USER || '';
    const password = process.env.DB_PASSWORD || '';
    return `Driver={${driver}};Server=${server};Database=${database};Uid=${user};Pwd=${password};`;
}

const dbConfig = {
    connectionString: buildConnectionString()
};

const poolPromise = new sql.ConnectionPool(dbConfig)
    .connect()
    .then(pool => {
        console.log('🟢 SQL Server bağlantısı başarıyla sağlandı.');
        return pool;
    })
    .catch(err => {
        console.error('🔴 SQL Server bağlantı hatası:', err.message || err);
        throw err;
    });

// Sunucu açılışında DB kapalıysa unhandled rejection ile süreci çökertmemek için yakala
poolPromise.catch(() => {});

module.exports = { sql, poolPromise };
