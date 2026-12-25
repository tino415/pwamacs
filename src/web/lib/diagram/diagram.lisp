;; The diagram of a Lisp buffer and the commands that evaluate one.

(define-mode 'lisp-mode
  :parent 'prog-mode
  :label "Lisp"
  :touch-row '(diagram-toggle eval-buffer "TAB" undo save-buffer isearch-forward))

(define-mode 'diagram-mode
  :label "Diagram"
  :touch-row '(diagram-toggle diagram-cycle-style diagram-add-step diagram-new-command eval-buffer undo save-buffer))

(add-hook 'after-init-hook 'diagram-show-restored)

(define-key lisp-mode-map "C-c C-d" 'diagram-toggle)
(define-key lisp-mode-map "C-c C-c" 'eval-buffer)
(define-key lisp-mode-map "C-M-x" 'eval-defun)

(define-key diagram-mode-map "C-c C-d" 'diagram-toggle)
(define-key diagram-mode-map "C-c C-c" 'eval-buffer)
(define-key diagram-mode-map "C-M-x" 'eval-defun)
(define-key diagram-mode-map "n" 'diagram-next-step)
(define-key diagram-mode-map "<down>" 'diagram-next-step)
(define-key diagram-mode-map "p" 'diagram-previous-step)
(define-key diagram-mode-map "<up>" 'diagram-previous-step)
(define-key diagram-mode-map "a" 'diagram-add-step)
(define-key diagram-mode-map "e" 'diagram-edit-step)
(define-key diagram-mode-map "RET" 'diagram-edit-step)
(define-key diagram-mode-map "d" 'diagram-delete-step)
(define-key diagram-mode-map "M-<up>" 'diagram-move-step-up)
(define-key diagram-mode-map "M-<down>" 'diagram-move-step-down)
(define-key diagram-mode-map "r" 'diagram-run-definition)
(define-key diagram-mode-map "q" 'diagram-toggle)
(define-key diagram-mode-map "v" 'diagram-cycle-style)
(define-key diagram-mode-map "TAB" 'diagram-toggle-fold)
