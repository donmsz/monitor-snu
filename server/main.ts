import { createApp } from './app'

const server = createApp(process.env.DATA_DIR ?? './data')
server.listen(8080, () => console.log('Rytm Snu: serwer danych działa na porcie 8080'))
process.on('SIGTERM', () => server.close(() => process.exit(0)))
