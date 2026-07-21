const express = require("express");
const router = express.Router();

// Zoho OAuth callback
router.get("/zoho/callback", (req, res) => {
  const { code, error } = req.query;

  if (error) {
    return res.status(400).json({
      error: error,
      description: "OAuth authorization failed",
    });
  }

  if (!code) {
    return res.status(400).json({
      error: "missing_code",
      description: "No authorization code received",
    });
  }

  // Display the code in a nice HTML format
  res.send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Authorization Code</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 40px; background: #f5f5f5; }
          .container { background: white; padding: 30px; border-radius: 8px; max-width: 600px; margin: 0 auto; }
          h1 { color: #333; }
          .code-box { 
            background: #f0f0f0; 
            padding: 15px; 
            border-radius: 5px; 
            font-family: monospace; 
            word-break: break-all;
            border: 2px solid #4CAF50;
          }
          .instructions { margin-top: 20px; color: #666; }
          button { background: #4CAF50; color: white; padding: 10px 20px; border: none; border-radius: 5px; cursor: pointer; }
          button:hover { background: #45a049; }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>✓ Authorization Successful!</h1>
          <p>Your authorization code has been generated. Copy it below:</p>
          
          <div class="code-box">${code}</div>
          
          <button onclick="navigator.clipboard.writeText('${code}'); alert('Code copied to clipboard!')">
            Copy Code
          </button>
          
          <div class="instructions">
            <h3>Next Steps:</h3>
            <ol>
              <li>Copy the code above</li>
              <li>Open PowerShell</li>
              <li>Run the command to exchange code for refresh token:
                <pre style="background: #f0f0f0; padding: 10px; border-radius: 5px; overflow-x: auto;">
\$body = @{
    grant_type = "authorization_code"
    client_id = "YOUR_CLIENT_ID"
    client_secret = "YOUR_CLIENT_SECRET"
    code = "${code}"
    redirect_uri = "http://localhost:7000/auth/zoho/callback"
} | ConvertTo-Json

Invoke-WebRequest -Uri "https://accounts.zoho.com/oauth/v2/token" \`
  -Method POST \`
  -ContentType "application/json" \`
  -Body \$body \`
  -UseBasicParsing | Select-Object -ExpandProperty Content
                </pre>
              </li>
              <li>Copy the <code>refresh_token</code> from the response</li>
              <li>Add it to your <code>.env</code> file</li>
            </ol>
          </div>
        </div>
      </body>
    </html>
  `);
});

module.exports = router;
