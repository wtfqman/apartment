module.exports = {
  apps: [
    {
      name: 'apartmentbot',
      script: 'src/index.js',
      cwd: '/opt/apartmentbot',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '300M',
      env: {
        NODE_ENV: 'production'
      },
      error_file: '/opt/apartmentbot/logs/error.log',
      out_file: '/opt/apartmentbot/logs/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss'
    }
  ]
};
