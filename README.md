# Outlook EML Exporter - Chrome Web Store Development Guide

## Overview

The Outlook EML Exporter is a Chrome extension that enables users to export Outlook Web mail to .eml files with embedded attachments. The extension intercepts authentication tokens from Outlook network requests and uses them to access the Outlook REST API and Microsoft Graph API to download emails and save them locally.

## Architecture

### Core Components

1. **Background Service Worker** (`background.js`)
   - Intercepts and caches Authorization: Bearer tokens
   - Listens to web requests from Outlook web pages
   - Provides token cache to content scripts

2. **Content Scripts** (`src/main.js`, `src/panel.js`)
   - Injects UI into Outlook web pages
   - Handles user interactions
   - Manages extension state and API calls

3. **API Client** (`src/api.js`)
   - Communicates with Microsoft Graph and Outlook REST APIs
   - Handles authentication and request formatting
   - Manages rate limiting and error handling

4. **File System Access** (`src/filesystem.js`)
   - Saves downloaded emails as .eml files
   - Manages folder structure and deduplication
   - Handles file permissions and naming

5. **Utility Functions** (`src/utils.js`, `src/jwt.js`, `src/token.js`)
   - JWT token parsing and validation
   - UTF-8 encoding utilities
   - Filename sanitization
   - Sleep and delay functions

### Execution Flow

1. **Token Detection** (Background Script)
   - Monitors Outlook network requests
   - Extracts Bearer tokens from Authorization headers
   - Caches tokens for content script access

2. **UI Injection** (Content Script)
   - Builds user interface with folder selection
   - Provides export, test, and stop buttons
   - Displays export progress and status

3. **API Authentication** (Content Script)
   - Retrieves cached tokens
   - Validates token format
   - Initiates API calls to Microsoft services

4. **Data Export** (Export Module)
   - Fetches folder list from Microsoft APIs
   - Downloads emails and attachments
   - Saves files locally using File System Access API
   - Manages progress and error reporting

## Development Setup

### Prerequisites

- Node.js 18+
- pnpm package manager
- Chrome browser for testing

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd outlook-extractor

# Install dependencies
pnpm install

# Run development server
pnpm dev
```

### Development Scripts

| Script            | Description                |
| ----------------- | -------------------------- |
| `pnpm typecheck`  | TypeScript type checking   |
| `pnpm lint`       | ESLint code quality checks |
| `pnpm format`     | Prettier code formatting   |
| `pnpm test`       | Run Vitest test suite      |
| `pnpm test:watch` | Run tests in watch mode    |

### Environment Variables

No environment variables required for development.

## Development Best Practices

### Code Quality

#### TypeScript

- Use JSDoc comments for all functions
- Define interfaces in `src/types.js`
- Run `pnpm typecheck` regularly

#### Linting

- Follow ESLint rules
- Use Prettier for formatting
- Run `pnpm lint` before committing

#### Testing

- Write comprehensive unit tests
- Use Vitest for testing
- Mock external API calls
- Test error conditions

### Security

#### Token Handling

- Store tokens in `chrome.storage.session`
- Session-only storage (cleared on browser close)
- No persistence to local storage

#### API Security

- Use HTTPS for all Microsoft API calls
- Validate token format before use
- Implement rate limiting
- Handle errors without exposing sensitive data

#### Content Security

- No external scripts or iframes
- No analytics or tracking
- Minimal permissions required

### Performance

#### Resource Management

- Implement request throttling
- Use efficient data structures
- Minimize DOM manipulation
- Lazy load resources

#### Error Handling

- Graceful degradation
- User-friendly error messages
- Detailed logging for debugging

## Contributing

### Code Contributions

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests
5. Submit a pull request

### Bug Reports

1. Open an issue in the repository
2. Include reproduction steps
3. Provide browser and version information
4. Include any relevant logs

### Documentation

- Update README.md with new information
- Add JSDoc comments for new functions
- Document any API changes

## License

This project is licensed under the MIT License.

## Acknowledgments

- **Microsoft APIs**: Outlook REST API and Microsoft Graph API
- **Chrome Extension APIs**: WebRequest, Storage, Scripting
- **Development Tools**: TypeScript, ESLint, Prettier, Vitest
- **Community**: Open source contributors and testers

---

_Last updated: 2026-06-14_
_Version: 1.0.0_
_Credits: This project is based on Outlook-EML-Exporter by DlfnAntx and modified by ESlalo149_

DlfnAntx Github: https://github.com/DlfnAntx
ESlalo149 Github: https://github.com/ESlalo149
