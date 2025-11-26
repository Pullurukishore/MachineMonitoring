# Machine Monitoring Backend

A Node.js backend service for monitoring C2000 and C3000 industrial machines. This service polls machines every 20 seconds to check their status (RUNNING or ERROR) and stores the data in PostgreSQL.

## Features

- **Multi-Protocol Support**: 
  - C3000: HTTP (CGI) primary with UDP (T3) fallback
  - C2000: UDP (T3) only
- **Automatic Polling**: Configurable polling interval (default: 20 seconds)
- **PostgreSQL Storage**: Persistent storage of machine status history
- **RESTful API**: JSON endpoints for status retrieval
- **Intelligent Fallback**: Automatic protocol switching for C3000 machines
- **Error Handling**: Comprehensive error handling and logging
- **Health Monitoring**: Built-in health check endpoints

## Project Structure

```
machine-monitor/
├── server.js              # Entry point (Express server)
├── package.json           # Dependencies and scripts
├── .env.example           # Environment configuration template
├── README.md              # This file
├── clients/               # Machine communication clients
│   ├── C2000UDPClient.js  # C2000 UDP/T3 client
│   ├── C3000HTTPClient.js # C3000 HTTP/CGI client
│   ├── C3000UDPClient.js  # C3000 UDP/T3 fallback client
│   └── C3000Client.js     # Unified C3000 client with fallback
├── manager/
│   └── MachineManager.js  # Manages multiple machines
├── db/
│   └── database.js        # PostgreSQL connection and queries
├── routes/
│   └── status.js          # /api/status endpoint
├── polling/
│   └── poller.js          # Polling job every 20s
└── public/                # Optional frontend static files
```

## Machine Configuration

The system is configured for:
- **5 × C3000 machines** (HTTP primary, UDP fallback)
- **1 × C2000 machine** (UDP only)

### Communication Protocols

#### C3000 Machines
- **Primary**: HTTP CGI on port 80
  - Endpoint: `http://<ip>/cgi-bin/status.cgi`
  - Parses web interface response for status
- **Fallback**: UDP T3 on port 2003
  - Uses T3 telegram protocol
  - Automatic fallback when HTTP fails

#### C2000 Machines
- **Only**: UDP T3 on port 2000
  - T3 telegram protocol based on documentation
  - Status request command 'W'

## Installation

1. **Clone and Install Dependencies**
   ```bash
   cd machine-monitoring-backend
   npm install
   ```

2. **Configure Environment**
   ```bash
   cp .env.example .env
   # Edit .env with your database credentials
   ```

3. **Setup PostgreSQL Database**
   ```sql
   CREATE DATABASE machine_monitoring;
   -- The application will create tables automatically
   ```

4. **Configure Machine IPs**
   Edit the machine IPs in `polling/poller.js` or use the API to add machines:
   ```javascript
   // Default configuration (modify as needed)
   C3000-1: 192.168.1.101
   C3000-2: 192.168.1.102
   C3000-3: 192.168.1.103
   C3000-4: 192.168.1.104
   C3000-5: 192.168.1.105
   C2000-1: 192.168.1.201
   ```

## Usage

### Start the Server
```bash
# Production
npm start

# Development (with auto-restart)
npm run dev
```

The server will:
1. Initialize the PostgreSQL database
2. Configure the 6 machines
3. Start polling every 20 seconds
4. Provide API endpoints on port 3000

### API Endpoints

#### Machine Status
- `GET /api/status` - Get all machine statuses (detailed)
- `GET /api/status/simple` - Get simple format as per requirements
- `GET /api/status/:machineId` - Get specific machine status
- `GET /api/status/summary` - Get status summary by machine type

#### Health & Monitoring
- `GET /api/status/health/check` - Health check endpoint
- `GET /api/polling/status` - Get polling service status

#### Control
- `POST /api/polling/trigger` - Manually trigger polling cycle
- `POST /api/polling/start` - Start polling service
- `POST /api/polling/stop` - Stop polling service

#### Machine Management
- `POST /api/machines` - Add a machine
- `DELETE /api/machines/:machineId` - Remove a machine

### Example API Response

**GET /api/status/simple** (as per requirements):
```json
[
  {
    "machine_id": "C3000-1",
    "status": "RUNNING",
    "last_updated": "2025-10-08T23:50:00Z"
  },
  {
    "machine_id": "C2000-1",
    "status": "ERROR",
    "last_updated": "2025-10-08T23:50:00Z"
  }
]
```

## Database Schema

```sql
CREATE TABLE machine_status (
  id SERIAL PRIMARY KEY,
  machine_id VARCHAR(50) NOT NULL UNIQUE,
  machine_type VARCHAR(10) NOT NULL CHECK (machine_type IN ('C2000', 'C3000')),
  ip VARCHAR(15) NOT NULL,
  port INTEGER NOT NULL,
  status VARCHAR(10) NOT NULL CHECK (status IN ('RUNNING', 'ERROR', 'UNKNOWN')),
  last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_HOST` | localhost | PostgreSQL host |
| `DB_PORT` | 5432 | PostgreSQL port |
| `DB_NAME` | machine_monitoring | Database name |
| `DB_USER` | postgres | Database user |
| `DB_PASSWORD` | password | Database password |
| `PORT` | 3000 | Server port |
| `POLLING_INTERVAL_MS` | 20000 | Polling interval (20 seconds) |
| `HTTP_TIMEOUT_MS` | 5000 | HTTP request timeout |
| `UDP_TIMEOUT_MS` | 5000 | UDP request timeout |

### Machine Configuration

You can add machines via API or modify the initialization in `polling/poller.js`:

```javascript
// Add via API
POST /api/machines
{
  "machineId": "C3000-6",
  "machineType": "C3000",
  "ip": "192.168.1.106",
  "port": 80
}
```

## Protocol Details

### T3 Telegram Protocol (C2000 & C3000 UDP)

Based on the provided documentation, the T3 protocol uses:
- STX (0x02) + Telegram ID + Function Code + Data + ETX (0x03)
- Function Code 'W' for status requests
- ASCII encoding with padding

### CGI Protocol (C3000 HTTP)

- Standard HTTP GET requests to `/cgi-bin/status.cgi`
- Parses HTML/text response for status indicators
- Looks for "Hello - Hello" pattern and operational fields

## Logging

The application uses Winston for logging:
- Console output with colors
- Configurable log levels
- Request/response logging
- Error tracking with stack traces

## Error Handling

- **Connection Timeouts**: 5-second timeout for all requests
- **Automatic Fallback**: C3000 switches to UDP when HTTP fails
- **Retry Logic**: Intelligent fallback switching based on success patterns
- **Database Resilience**: Continues operation even with temporary DB issues
- **Graceful Shutdown**: Proper cleanup on SIGINT/SIGTERM

## Monitoring & Health Checks

- **Health Endpoint**: `/api/status/health/check`
- **Polling Status**: Real-time polling service status
- **Machine Statistics**: Success rates and error counts
- **Database Health**: Connection status monitoring

## Development

### Adding New Machine Types

1. Create a new client in `clients/`
2. Add machine type to database schema
3. Update `MachineManager.js` to handle the new type
4. Add configuration in `poller.js`

### Extending Protocols

The modular design allows easy extension:
- Implement new client classes
- Add protocol-specific parsing logic
- Update the unified client for fallback support

## Production Deployment

1. **Environment Setup**
   - Configure production database
   - Set appropriate environment variables
   - Configure machine IP addresses

2. **Process Management**
   ```bash
   # Using PM2
   npm install -g pm2
   pm2 start server.js --name machine-monitor
   pm2 startup
   pm2 save
   ```

3. **Monitoring**
   - Monitor logs: `pm2 logs machine-monitor`
   - Health checks: `curl http://localhost:3000/api/status/health/check`
   - Database monitoring

## Troubleshooting

### Common Issues

1. **Database Connection Failed**
   - Check PostgreSQL is running
   - Verify credentials in `.env`
   - Check network connectivity

2. **Machine Not Responding**
   - Verify IP addresses and ports
   - Check network connectivity
   - Review machine-specific logs

3. **HTTP Fallback Not Working**
   - Check C3000 UDP port 2003 accessibility
   - Verify T3 protocol implementation
   - Review fallback logic in logs

### Debug Mode

Set `LOG_LEVEL=debug` in `.env` for detailed logging:
```bash
LOG_LEVEL=debug npm start
```

## License

MIT License - See LICENSE file for details.

## Support

For issues and questions:
1. Check the logs for error details
2. Verify network connectivity to machines
3. Test individual machine connections
4. Review the API health check endpoint
