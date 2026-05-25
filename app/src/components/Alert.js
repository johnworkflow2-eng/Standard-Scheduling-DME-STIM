import "./Alert.css";

function Alert({ type = "success", message, visible = true }) {
  if (!visible) return null;

  return (
    <div className={`alert alert--${type}`}>
      {type === "success" && "✓ "}
      {type === "error" && "✕ "}
      {type === "warning" && "⚠ "}
      {type === "info" && "ℹ "}
      {message}
    </div>
  );
}

export default Alert;
